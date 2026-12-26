<?php

declare(strict_types=1);

namespace App\Modules\Production\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Production\Models\ProductionBatch;
use App\Modules\Production\Models\ProductionMaterial;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Auth\RoleResolver;
use App\Support\Math\DecimalMath;
use App\Support\Sequences\NumberSequenceInterface;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CreateProductionBatchAction
{
    public function __construct(
        private readonly NumberSequenceInterface $sequences,
        private readonly StockLotIssuerInterface $stockIssuer,
        private readonly StockLotReceiverInterface $stockReceiver,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function execute(array $data, int $userId): ProductionBatch
    {
        return DB::transaction(function () use ($data, $userId): ProductionBatch {
            $finishedItemId = (int) $data['finished_item_id'];
            $producedQty = DecimalMath::qty((string) $data['produced_quantity']);
            $wasteKg = DecimalMath::qty((string) ($data['waste_kg'] ?? '0.000'));
            $batchDate = (string) $data['batch_date'];
            $skipPackagingReason = StringNormalizer::nullableTrim($data['skip_packaging_reason'] ?? null);
            $rawMaterials = array_values((array) $data['materials']);

            DatePolicyGuard::assertAllowed($batchDate, 'batch_date');
            $actorRole = RoleResolver::forUserId($userId);
            $hasPreferredLot = collect($rawMaterials)->contains(static fn (array $m): bool => isset($m['preferred_lot_id']) && (int) $m['preferred_lot_id'] > 0);
            if ($hasPreferredLot && $actorRole !== 'owner') {
                throw ValidationException::withMessages([
                    'materials' => ['اختيار دفعة محددة بدلاً من FIFO مسموح لصاحب المصنع فقط'],
                ]);
            }

            if (! DecimalMath::isPositive($producedQty)) {
                throw ValidationException::withMessages([
                    'produced_quantity' => ['الكمية المنتجة يجب أن تكون أكبر من صفر'],
                ]);
            }

            // Deterministic lock ordering: all involved items (finished + materials) sorted ascending by id.
            $allItemIds = array_values(array_unique(array_merge(
                [$finishedItemId],
                array_map(static fn (array $m): int => (int) $m['item_id'], $rawMaterials),
            )));
            sort($allItemIds);

            $lockedItems = Item::query()
                ->whereIn('id', $allItemIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            /** @var Item|null $finishedItem */
            $finishedItem = $lockedItems->get($finishedItemId);
            if ($finishedItem === null || $finishedItem->type !== 'finished') {
                throw ValidationException::withMessages([
                    'finished_item_id' => ['يجب اختيار صنف من نوع (منتج تام)'],
                ]);
            }
            if (! $finishedItem->is_active) {
                throw ValidationException::withMessages([
                    'finished_item_id' => ["الموديل ({$finishedItem->name}) موقوف حالياً"],
                ]);
            }
            if ($finishedItem->unit === 'piece' && ! DecimalMath::isWholeNumber($producedQty)) {
                throw ValidationException::withMessages([
                    'produced_quantity' => ['الكمية المنتجة للأصناف بالقطعة يجب أن تكون عدداً صحيحاً بدون كسور'],
                ]);
            }

            $totalFabricUsed = '0.000';
            $qtyByMaterialId = [];
            foreach ($rawMaterials as $idx => $mat) {
                /** @var Item|null $matItem */
                $matItem = $lockedItems->get((int) $mat['item_id']);
                if ($matItem === null || ! in_array($matItem->type, ['fabric', 'supply'], true)) {
                    throw ValidationException::withMessages([
                        "materials.{$idx}.item_id" => ['الخامات المسحوبة يجب أن تكون قماش أو مستلزمات فقط'],
                    ]);
                }
                if (! $matItem->is_active) {
                    throw ValidationException::withMessages([
                        "materials.{$idx}.item_id" => ["الصنف ({$matItem->name}) موقوف حالياً"],
                    ]);
                }
                if (! DecimalMath::isPositive((string) $mat['quantity_used'])) {
                    throw ValidationException::withMessages([
                        "materials.{$idx}.quantity_used" => ['الكمية المسحوبة يجب أن تكون أكبر من صفر'],
                    ]);
                }
                if ($matItem->type === 'fabric') {
                    $totalFabricUsed = DecimalMath::addQty($totalFabricUsed, (string) $mat['quantity_used']);
                }
                $mId = (int) $mat['item_id'];
                $qtyByMaterialId[$mId] = DecimalMath::addQty(
                    $qtyByMaterialId[$mId] ?? '0.000',
                    DecimalMath::qty((string) $mat['quantity_used']),
                );
            }

            // waste_kg is strictly informational share of pulled fabric (NOT an extra deduction)
            if (DecimalMath::isPositive($wasteKg)) {
                if (! DecimalMath::isPositive($totalFabricUsed)) {
                    throw ValidationException::withMessages([
                        'waste_kg' => ['لا يمكن تسجيل هالك قصاقيص بدون سحب خام قماش في نفس الشيفت'],
                    ]);
                }
                if (DecimalMath::gte($wasteKg, $totalFabricUsed)) {
                    throw ValidationException::withMessages([
                        'waste_kg' => ["كمية الهالك ({$wasteKg} كجم) يجب أن تكون أقل من إجمالي القماش المسحوب ({$totalFabricUsed} كجم) — الهالك جزء من القماش المسحوب لا كمية إضافية"],
                    ]);
                }
            }

            // Enforce EXACT packaging quantities from recipe unless owner gives documented skip/override reason
            $piecesProduced = $finishedItem->unit === 'dozen'
                ? DecimalMath::mul($producedQty, (string) max(1, (int) $finishedItem->pieces_per_unit), DecimalMath::QTY_SCALE)
                : $producedQty;
            $packagingDefaults = $finishedItem->packagingDefaults()->with('supplyItem:id,name,is_active')->get();
            $missingPackaging = [];
            $inactivePackaging = [];
            foreach ($packagingDefaults as $pkg) {
                if ($pkg->supplyItem !== null && ! $pkg->supplyItem->is_active && DecimalMath::isPositive((string) $pkg->qty_per_piece)) {
                    $inactivePackaging[] = $pkg->supplyItem->name;

                    continue;
                }
                if ($pkg->supplyItem !== null && $pkg->supplyItem->is_active && DecimalMath::isPositive((string) $pkg->qty_per_piece)) {
                    $requiredQty = DecimalMath::mul($piecesProduced, (string) $pkg->qty_per_piece, DecimalMath::QTY_SCALE);
                    $actualQty = $qtyByMaterialId[(int) $pkg->supply_item_id] ?? '0.000';
                    if (! DecimalMath::eq($actualQty, $requiredQty)) {
                        $missingPackaging[] = "{$pkg->supplyItem->name} (المطلوب بدقة {$requiredQty}، المسحوب {$actualQty})";
                    }
                }
            }
            if ($inactivePackaging !== []) {
                if ($actorRole !== 'owner' || $skipPackagingReason === null || mb_strlen($skipPackagingReason) < 5) {
                    $names = implode('، ', $inactivePackaging);
                    throw ValidationException::withMessages([
                        'materials' => ["وصفة التغليف تحتوي على مستلزمات موقوفة ({$names}) — استبدلها من إعدادات التغليف أو أضف سبب تخطي بصلاحية صاحب المصنع"],
                    ]);
                }
                $missingPackaging = array_merge($missingPackaging, array_map(static fn (string $n): string => "{$n} (موقوف في الوصفة)", $inactivePackaging));
            }
            if ($missingPackaging !== []) {
                if ($actorRole !== 'owner' || $skipPackagingReason === null || mb_strlen($skipPackagingReason) < 5) {
                    $names = implode('، ', $missingPackaging);
                    throw ValidationException::withMessages([
                        'materials' => ["وصفة التغليف تشترط الكميات التالية: {$names} — استكملها أو أضف سبب تخطي بصلاحية صاحب المصنع"],
                    ]);
                }
            }

            $batchCode = $this->sequences->next('production_batch', 'PRD', 6);
            $batch = ProductionBatch::query()->create([
                'batch_code' => $batchCode,
                'finished_item_id' => $finishedItem->id,
                'produced_quantity' => $producedQty,
                'waste_kg' => $wasteKg,
                'total_material_cost' => '0.00',
                'unit_cost' => '0.0000',
                'batch_date' => $batchDate,
                'status' => 'posted',
                'notes' => StringNormalizer::nullableTrim($data['notes'] ?? null),
                'created_by' => $userId,
            ]);

            $materialCosts = [];
            foreach ($rawMaterials as $mat) {
                $qtyUsed = DecimalMath::qty((string) $mat['quantity_used']);
                $preferredLotId = isset($mat['preferred_lot_id']) ? (int) $mat['preferred_lot_id'] : null;

                $materialRow = ProductionMaterial::query()->create([
                    'production_batch_id' => $batch->id,
                    'item_id' => (int) $mat['item_id'],
                    'quantity_used' => $qtyUsed,
                    'total_cost' => '0.00',
                    'preferred_lot_id' => $preferredLotId,
                ]);

                $issued = $this->stockIssuer->issueFromLots(
                    itemId: (int) $mat['item_id'],
                    quantity: $qtyUsed,
                    allocatableType: 'production_material',
                    allocatableId: $materialRow->id,
                    referenceType: 'production_batch',
                    referenceId: $batch->id,
                    createdBy: $userId,
                    preferredLotId: $preferredLotId,
                    notes: "سحب خام لتقفيل {$batchCode}",
                );

                $materialRow->update(['total_cost' => $issued['total_cost']]);
                $materialCosts[] = $issued['total_cost'];
            }

            $totalMaterialCost = DecimalMath::sumMoney($materialCosts);
            if (DecimalMath::exceedsMaxMoney($totalMaterialCost)) {
                throw ValidationException::withMessages([
                    'materials' => ['إجمالي تكلفة الخامات يتجاوز الحد الأقصى المسموح به'],
                ]);
            }
            $unitCost = DecimalMath::costPerUnit($totalMaterialCost, $producedQty);
            if (DecimalMath::exceedsMaxCost($unitCost)) {
                throw ValidationException::withMessages([
                    'produced_quantity' => ['تكلفة الوحدة الناتجة تتجاوز الحد الأقصى المسموح به'],
                ]);
            }

            $batch->update([
                'total_material_cost' => $totalMaterialCost,
                'unit_cost' => $unitCost,
            ]);

            if ($missingPackaging !== [] && $skipPackagingReason !== null) {
                AuditLogger::log(
                    action: 'production.packaging_skipped',
                    entityType: 'production_batch',
                    entityId: $batch->id,
                    userId: $userId,
                    reason: $skipPackagingReason,
                    after: ['missing_packaging' => $missingPackaging],
                );
            }

            $this->stockReceiver->receiveLot(
                itemId: $finishedItem->id,
                partyId: null,
                sourceType: 'production',
                sourceId: $batch->id,
                quantity: $producedQty,
                unitCost: $unitCost,
                receivedDate: $batchDate,
                referenceType: 'production_batch',
                referenceId: $batch->id,
                createdBy: $userId,
                notes: "تقفيل شيفت {$batchCode}",
            );

            return $batch->load(['finishedItem:id,code,name,unit', 'materials.item:id,code,name,unit,type']);
        });
    }
}
