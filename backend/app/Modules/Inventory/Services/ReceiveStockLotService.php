<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Services;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Inventory\Models\StockLot;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class ReceiveStockLotService implements StockLotReceiverInterface
{
    public function __construct(
        private readonly StockMovementRecorder $movements,
    ) {}

    public function receiveLot(
        int $itemId,
        ?int $partyId,
        string $sourceType,
        ?int $sourceId,
        string $quantity,
        string $unitCost,
        string $receivedDate,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?int $rollsCount = null,
        ?string $notes = null,
    ): StockLot {
        $safeQty = DecimalMath::qty($quantity);
        $safeUnitCost = DecimalMath::cost($unitCost);

        if (! DecimalMath::isPositive($safeQty)) {
            throw ValidationException::withMessages([
                'quantity' => ['الكمية الواردة يجب أن تكون أكبر من صفر'],
            ]);
        }

        if (DecimalMath::isNegative($safeUnitCost)) {
            throw ValidationException::withMessages([
                'unit_cost' => ['تكلفة الوحدة لا يمكن أن تكون سالبة'],
            ]);
        }

        return DB::transaction(function () use (
            $itemId,
            $partyId,
            $sourceType,
            $sourceId,
            $safeQty,
            $safeUnitCost,
            $receivedDate,
            $referenceType,
            $referenceId,
            $createdBy,
            $rollsCount,
            $notes,
        ): StockLot {
            /** @var Item $item */
            $item = Item::query()->where('id', $itemId)->lockForUpdate()->firstOrFail();

            $lot = StockLot::query()->create([
                'item_id' => $item->id,
                'party_id' => $partyId,
                'source_type' => $sourceType,
                'source_id' => $sourceId,
                'rolls_count' => $rollsCount,
                'unit_cost' => $safeUnitCost,
                'initial_qty' => $safeQty,
                'remaining_qty' => $safeQty,
                'received_date' => $receivedDate,
                'notes' => $notes,
            ]);

            $stockAfter = DecimalMath::addQty((string) $item->current_stock, $safeQty);
            $item->update(['current_stock' => $stockAfter]);

            $this->movements->record(
                itemId: $item->id,
                stockLotId: $lot->id,
                stockBucket: 'normal',
                direction: 'in',
                quantity: $safeQty,
                unitCost: $safeUnitCost,
                stockAfter: $stockAfter,
                referenceType: $referenceType,
                referenceId: $referenceId,
                createdBy: $createdBy,
                notes: $notes,
            );

            return $lot;
        });
    }

    public function reverseReceivedLot(
        string $sourceType,
        int $sourceId,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?string $notes = null,
    ): void {
        DB::transaction(function () use (
            $sourceType,
            $sourceId,
            $referenceType,
            $referenceId,
            $createdBy,
            $notes,
        ): void {
            // Read item_id first without locking so lock order stays strictly items -> stock_lots.
            $lotMeta = StockLot::query()
                ->select(['id', 'item_id'])
                ->where('source_type', $sourceType)
                ->where('source_id', $sourceId)
                ->first();

            if ($lotMeta === null) {
                throw ValidationException::withMessages([
                    'invoice' => ['تعذر العثور على دفعة المخزون المرتبطة بهذا البند'],
                ]);
            }

            /** @var Item $item */
            $item = Item::query()->where('id', $lotMeta->item_id)->lockForUpdate()->firstOrFail();

            $lot = StockLot::query()
                ->where('id', $lotMeta->id)
                ->lockForUpdate()
                ->firstOrFail();

            $initialQty = DecimalMath::qty((string) $lot->initial_qty);
            $remainingQty = DecimalMath::qty((string) $lot->remaining_qty);

            if (! DecimalMath::eq($remainingQty, $initialQty)) {
                throw ValidationException::withMessages([
                    'invoice' => ['لا يمكن إلغاء هذه الفاتورة لأن جزءاً من الكمية الواردة تم استخدامه أو صرفه بالفعل'],
                ]);
            }

            if (DecimalMath::lt((string) $item->current_stock, $initialQty)) {
                throw ValidationException::withMessages([
                    'invoice' => ["لا يمكن إلغاء الفاتورة لأن رصيد الصنف ({$item->name}) أقل من الكمية المراد عكسها"],
                ]);
            }

            $lot->update(['remaining_qty' => '0.000']);
            $stockAfter = DecimalMath::subQty((string) $item->current_stock, $initialQty);
            $item->update(['current_stock' => $stockAfter]);

            $this->movements->record(
                itemId: $item->id,
                stockLotId: $lot->id,
                stockBucket: 'normal',
                direction: 'out',
                quantity: $initialQty,
                unitCost: DecimalMath::cost((string) $lot->unit_cost),
                stockAfter: $stockAfter,
                referenceType: $referenceType,
                referenceId: $referenceId,
                createdBy: $createdBy,
                notes: $notes,
            );
        });
    }
}
