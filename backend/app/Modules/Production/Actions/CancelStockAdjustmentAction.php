<?php

declare(strict_types=1);

namespace App\Modules\Production\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Inventory\Services\DamagedLotLedgerService;
use App\Modules\Production\Models\StockAdjustment;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CancelStockAdjustmentAction
{
    public function __construct(
        private readonly StockLotReceiverInterface $stockReceiver,
        private readonly StockLotIssuerInterface $stockIssuer,
        private readonly StockBucketServiceInterface $stockBuckets,
        private readonly DamagedLotLedgerService $damagedLots,
    ) {}

    public function execute(int $adjustmentId, int $userId): StockAdjustment
    {
        return DB::transaction(function () use ($adjustmentId, $userId): StockAdjustment {
            $adj = StockAdjustment::query()->where('id', $adjustmentId)->lockForUpdate()->firstOrFail();
            DatePolicyGuard::assertPeriodOpenForCancel(now()->toDateString(), 'adjustment');
            if ($adj->status === 'cancelled') {
                throw ValidationException::withMessages([
                    'adjustment' => ['تم إلغاء حركة التسوية هذه مسبقاً'],
                ]);
            }

            // Lock item deterministically before reversing lots/buckets.
            Item::query()->where('id', $adj->item_id)->lockForUpdate()->firstOrFail();

            $diff = DecimalMath::qty((string) $adj->diff_qty);
            $absQty = ltrim($diff, '-');
            $unitCost = DecimalMath::cost((string) $adj->unit_cost);
            $type = (string) $adj->adjustment_type;

            if ($type === 'opening_stock') {
                $this->stockReceiver->reverseReceivedLot(
                    sourceType: 'opening',
                    sourceId: $adj->id,
                    referenceType: 'stock_adjustment_cancel',
                    referenceId: $adj->id,
                    createdBy: $userId,
                    notes: "إلغاء رصيد افتتاحي {$adj->adjustment_number}",
                );
            } elseif ($type === 'count_correction') {
                if (DecimalMath::isPositive($diff)) {
                    $this->stockReceiver->reverseReceivedLot(
                        sourceType: 'adjustment',
                        sourceId: $adj->id,
                        referenceType: 'stock_adjustment_cancel',
                        referenceId: $adj->id,
                        createdBy: $userId,
                        notes: "إلغاء زيادة جرد {$adj->adjustment_number}",
                    );
                } else {
                    $this->stockIssuer->restoreAllocatedLots(
                        itemId: (int) $adj->item_id,
                        allocatableType: 'stock_adjustment',
                        allocatableId: $adj->id,
                        referenceType: 'stock_adjustment_cancel',
                        referenceId: $adj->id,
                        createdBy: $userId,
                        notes: "إلغاء عجز جرد {$adj->adjustment_number}",
                    );
                }
            } elseif ($type === 'repair_to_normal') {
                $this->stockReceiver->reverseReceivedLot(
                    sourceType: 'adjustment',
                    sourceId: $adj->id,
                    referenceType: 'stock_adjustment_cancel',
                    referenceId: $adj->id,
                    createdBy: $userId,
                    notes: "إلغاء إصلاح توالف {$adj->adjustment_number}",
                );
                $this->damagedLots->restoreOnCancel(
                    itemId: (int) $adj->item_id,
                    sourceType: 'stock_adjustment_cancel',
                    sourceId: $adj->id,
                    quantity: $absQty,
                    unitCost: $unitCost,
                    receivedDate: now()->toDateString(),
                    notes: "إرجاع للتوالف لإلغاء {$adj->adjustment_number}",
                );
                $this->stockBuckets->receiveDamaged(
                    itemId: (int) $adj->item_id,
                    quantity: $absQty,
                    unitCost: $unitCost,
                    referenceType: 'stock_adjustment_cancel',
                    referenceId: $adj->id,
                    createdBy: $userId,
                    notes: "إرجاع للتوالف لإلغاء {$adj->adjustment_number}",
                );
            } elseif ($type === 'damaged_writeoff') {
                $this->damagedLots->restoreOnCancel(
                    itemId: (int) $adj->item_id,
                    sourceType: 'stock_adjustment_cancel',
                    sourceId: $adj->id,
                    quantity: $absQty,
                    unitCost: $unitCost,
                    receivedDate: now()->toDateString(),
                    notes: "إلغاء إعدام توالف {$adj->adjustment_number}",
                );
                $this->stockBuckets->receiveDamaged(
                    itemId: (int) $adj->item_id,
                    quantity: $absQty,
                    unitCost: $unitCost,
                    referenceType: 'stock_adjustment_cancel',
                    referenceId: $adj->id,
                    createdBy: $userId,
                    notes: "إلغاء إعدام توالف {$adj->adjustment_number}",
                );
            }

            $adj->update(['status' => 'cancelled']);

            AuditLogger::log(
                action: 'stock_adjustment.cancelled',
                entityType: 'stock_adjustment',
                entityId: $adj->id,
                userId: $userId,
                reason: "إلغاء تسوية {$adj->adjustment_number}",
            );

            return $adj->load(['item:id,code,name,unit,type', 'supplier:id,name']);
        });
    }
}
