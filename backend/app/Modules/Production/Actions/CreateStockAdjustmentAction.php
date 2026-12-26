<?php

declare(strict_types=1);

namespace App\Modules\Production\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Inventory\Services\DamagedLotLedgerService;
use App\Modules\Parties\Models\Party;
use App\Modules\Production\Models\StockAdjustment;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Math\DecimalMath;
use App\Support\Sequences\NumberSequenceInterface;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CreateStockAdjustmentAction
{
    public function __construct(
        private readonly NumberSequenceInterface $sequences,
        private readonly StockLotReceiverInterface $stockReceiver,
        private readonly StockLotIssuerInterface $stockIssuer,
        private readonly StockBucketServiceInterface $stockBuckets,
        private readonly DamagedLotLedgerService $damagedLots,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function execute(array $data, int $userId): StockAdjustment
    {
        return DB::transaction(function () use ($data, $userId): StockAdjustment {
            $itemId = (int) $data['item_id'];
            $type = (string) $data['adjustment_type'];
            $inputQty = DecimalMath::qty((string) $data['quantity']);
            $date = (string) $data['adjustment_date'];
            $partyId = isset($data['party_id']) ? (int) $data['party_id'] : null;
            $notes = StringNormalizer::nullableTrim($data['notes'] ?? null);

            DatePolicyGuard::assertAllowed($date, 'adjustment_date');

            if ($partyId !== null) {
                $supplier = Party::query()->where('id', $partyId)->lockForUpdate()->first();
                if ($supplier === null || $supplier->type !== 'supplier') {
                    throw ValidationException::withMessages([
                        'party_id' => ['المورد المحدد غير موجود'],
                    ]);
                }
            }

            /** @var Item $item */
            $item = Item::query()->where('id', $itemId)->lockForUpdate()->first();
            if ($item === null) {
                throw ValidationException::withMessages(['item_id' => ['الصنف المحدد غير موجود']]);
            }

            $unitCost = isset($data['unit_cost']) && trim((string) $data['unit_cost']) !== ''
                ? DecimalMath::cost((string) $data['unit_cost'])
                : DecimalMath::cost((string) $item->default_cost_price);

            $adjNumber = $this->sequences->next('stock_adjustment', 'ADJ', 6);
            $normalBefore = DecimalMath::qty((string) $item->current_stock);
            $damagedBefore = DecimalMath::qty((string) $item->damaged_stock);

            if ($type === 'count_correction') {
                $diff = DecimalMath::subQty($inputQty, $normalBefore);
                if (DecimalMath::isZero($diff)) {
                    throw ValidationException::withMessages([
                        'quantity' => ['الرصيد الفعلي يطابق رصيد البرنامج بالفعل ولا يوجد فرق للتسوية'],
                    ]);
                }

                $adj = StockAdjustment::query()->create([
                    'adjustment_number' => $adjNumber,
                    'item_id' => $item->id,
                    'stock_bucket' => 'normal',
                    'adjustment_type' => $type,
                    'system_qty_before' => $normalBefore,
                    'actual_qty_after' => $inputQty,
                    'diff_qty' => $diff,
                    'unit_cost' => $unitCost,
                    'total_cost' => '0.00',
                    'party_id' => null,
                    'adjustment_date' => $date,
                    'status' => 'posted',
                    'notes' => $notes ?? 'تسوية جرد فعلية',
                    'created_by' => $userId,
                ]);

                if (DecimalMath::isPositive($diff)) {
                    $this->stockReceiver->receiveLot(
                        itemId: $item->id,
                        partyId: null,
                        sourceType: 'adjustment',
                        sourceId: $adj->id,
                        quantity: $diff,
                        unitCost: $unitCost,
                        receivedDate: $date,
                        referenceType: 'stock_adjustment',
                        referenceId: $adj->id,
                        createdBy: $userId,
                        notes: $notes ?? "زيادة جرد {$adjNumber}",
                    );
                    $totalCost = DecimalMath::mul($diff, $unitCost, DecimalMath::MONEY_SCALE);
                } else {
                    $shortage = ltrim($diff, '-');
                    $issued = $this->stockIssuer->issueFromLots(
                        itemId: $item->id,
                        quantity: $shortage,
                        allocatableType: 'stock_adjustment',
                        allocatableId: $adj->id,
                        referenceType: 'stock_adjustment',
                        referenceId: $adj->id,
                        createdBy: $userId,
                        notes: $notes ?? "عجز/استهلاك جرد {$adjNumber}",
                    );
                    $totalCost = $issued['total_cost'];
                }

                $adj->update(['total_cost' => $totalCost]);

                return $adj->load(['item:id,code,name,unit,type', 'supplier:id,name']);
            }

            if (! DecimalMath::isPositive($inputQty)) {
                throw ValidationException::withMessages([
                    'quantity' => ['الكمية يجب أن تكون أكبر من صفر'],
                ]);
            }

            if ($type === 'opening_stock') {
                $after = DecimalMath::addQty($normalBefore, $inputQty);
                $totalCost = DecimalMath::mul($inputQty, $unitCost, DecimalMath::MONEY_SCALE);

                $adj = StockAdjustment::query()->create([
                    'adjustment_number' => $adjNumber,
                    'item_id' => $item->id,
                    'stock_bucket' => 'normal',
                    'adjustment_type' => $type,
                    'system_qty_before' => $normalBefore,
                    'actual_qty_after' => $after,
                    'diff_qty' => $inputQty,
                    'unit_cost' => $unitCost,
                    'total_cost' => $totalCost,
                    'party_id' => $partyId,
                    'adjustment_date' => $date,
                    'status' => 'posted',
                    'notes' => $notes ?? 'رصيد افتتاحي للمخزن',
                    'created_by' => $userId,
                ]);

                $this->stockReceiver->receiveLot(
                    itemId: $item->id,
                    partyId: $partyId,
                    sourceType: 'opening',
                    sourceId: $adj->id,
                    quantity: $inputQty,
                    unitCost: $unitCost,
                    receivedDate: $date,
                    referenceType: 'stock_adjustment',
                    referenceId: $adj->id,
                    createdBy: $userId,
                    notes: $notes ?? "رصيد افتتاحي {$adjNumber}",
                );

                return $adj->load(['item:id,code,name,unit,type', 'supplier:id,name']);
            }

            if ($type === 'repair_to_normal') {
                // Consume damaged lots FIFO with exact allocation rows (no unlotted silent zero pull!).
                $adj = StockAdjustment::query()->create([
                    'adjustment_number' => $adjNumber,
                    'item_id' => $item->id,
                    'stock_bucket' => 'damaged',
                    'adjustment_type' => $type,
                    'system_qty_before' => $damagedBefore,
                    'actual_qty_after' => DecimalMath::subQty($damagedBefore, $inputQty),
                    'diff_qty' => '-'.$inputQty,
                    'unit_cost' => '0.0000',
                    'total_cost' => '0.00',
                    'party_id' => null,
                    'adjustment_date' => $date,
                    'status' => 'posted',
                    'notes' => $notes ?? 'إصلاح توالف وإعادتها للمخزن السليم',
                    'created_by' => $userId,
                ]);

                $damagedOut = $this->damagedLots->consumeFifo(
                    itemId: $item->id,
                    quantity: $inputQty,
                    allocatableType: 'stock_adjustment',
                    allocatableId: $adj->id,
                );
                $effectiveCost = $damagedOut['weighted_unit_cost'];
                $totalCost = $damagedOut['total_cost'];
                $adj->update(['unit_cost' => $effectiveCost, 'total_cost' => $totalCost]);

                $this->stockBuckets->issueDamaged(
                    itemId: $item->id,
                    quantity: $inputQty,
                    unitCost: $effectiveCost,
                    referenceType: 'stock_adjustment',
                    referenceId: $adj->id,
                    createdBy: $userId,
                    notes: $notes ?? "تحويل من التوالف للسليم {$adjNumber}",
                );

                $this->stockReceiver->receiveLot(
                    itemId: $item->id,
                    partyId: null,
                    sourceType: 'adjustment',
                    sourceId: $adj->id,
                    quantity: $inputQty,
                    unitCost: $effectiveCost,
                    receivedDate: $date,
                    referenceType: 'stock_adjustment',
                    referenceId: $adj->id,
                    createdBy: $userId,
                    notes: $notes ?? "دخول بعد إصلاح التوالف {$adjNumber}",
                );

                AuditLogger::log(
                    action: 'stock_adjustment.repair',
                    entityType: 'stock_adjustment',
                    entityId: $adj->id,
                    userId: $userId,
                    reason: $notes,
                    after: ['quantity' => $inputQty, 'unit_cost' => $effectiveCost, 'total_cost' => $totalCost],
                );

                return $adj->load(['item:id,code,name,unit,type', 'supplier:id,name']);
            }

            // damaged_writeoff: cost was already expensed when damaged return arrived (no COGS reversal on damaged return).
            // Record total_cost = 0.00 so Analytics never double-counts the loss; still allocate exact damaged lot!
            $adj = StockAdjustment::query()->create([
                'adjustment_number' => $adjNumber,
                'item_id' => $item->id,
                'stock_bucket' => 'damaged',
                'adjustment_type' => $type,
                'system_qty_before' => $damagedBefore,
                'actual_qty_after' => DecimalMath::subQty($damagedBefore, $inputQty),
                'diff_qty' => '-'.$inputQty,
                'unit_cost' => '0.0000',
                'total_cost' => '0.00',
                'party_id' => null,
                'adjustment_date' => $date,
                'status' => 'posted',
                'notes' => $notes ?? 'إعدام توالف غير قابلة للإصلاح (التكلفة محمّلة مسبقاً عند المرتجع)',
                'created_by' => $userId,
            ]);

            $damagedOut = $this->damagedLots->consumeFifo(
                itemId: $item->id,
                quantity: $inputQty,
                allocatableType: 'stock_adjustment',
                allocatableId: $adj->id,
            );
            $refCost = $damagedOut['weighted_unit_cost'];
            $adj->update(['unit_cost' => $refCost]);

            $this->stockBuckets->issueDamaged(
                itemId: $item->id,
                quantity: $inputQty,
                unitCost: $refCost,
                referenceType: 'stock_adjustment',
                referenceId: $adj->id,
                createdBy: $userId,
                notes: $notes ?? "إعدام توالف {$adjNumber} (تكلفة مرجعية: {$damagedOut['total_cost']})",
            );

            AuditLogger::log(
                action: 'stock_adjustment.damaged_writeoff',
                entityType: 'stock_adjustment',
                entityId: $adj->id,
                userId: $userId,
                reason: $notes,
                after: ['quantity' => $inputQty, 'reference_cost' => $damagedOut['total_cost']],
            );

            return $adj->load(['item:id,code,name,unit,type', 'supplier:id,name']);
        });
    }
}
