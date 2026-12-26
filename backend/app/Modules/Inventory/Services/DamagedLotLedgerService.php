<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Services;

use App\Modules\Inventory\Models\DamagedStockLot;
use App\Support\Math\DecimalMath;
use Illuminate\Validation\ValidationException;

/**
 * Tracks damaged / second-grade stock lots FIFO so repairs, second-grade sales,
 * and write-offs never lose unit cost identity or drift from items.damaged_stock.
 */
final class DamagedLotLedgerService
{
    /**
     * @return array{total_cost: string, weighted_unit_cost: string, consumed: list<array{lot_id: int, qty: string, unit_cost: string}>}
     */
    public function consumeFifo(int $itemId, string $quantity, bool $allowUnlottedLegacy = true): array
    {
        $needed = DecimalMath::qty($quantity);
        if (! DecimalMath::isPositive($needed)) {
            throw ValidationException::withMessages(['quantity' => ['الكمية يجب أن تكون أكبر من صفر']]);
        }

        $lots = DamagedStockLot::query()
            ->where('item_id', $itemId)
            ->where('remaining_qty', '>', 0)
            ->orderBy('received_date')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        $totalCost = '0.00';
        $remainingToTake = $needed;
        $consumed = [];

        foreach ($lots as $lot) {
            if (! DecimalMath::isPositive($remainingToTake)) {
                break;
            }
            $lotAvail = DecimalMath::qty((string) $lot->remaining_qty);
            $take = DecimalMath::lt($lotAvail, $remainingToTake) ? $lotAvail : $remainingToTake;
            $lot->update([
                'remaining_qty' => DecimalMath::subQty($lotAvail, $take),
            ]);
            $cost = DecimalMath::cost((string) $lot->unit_cost);
            $lineVal = DecimalMath::mul($take, $cost, DecimalMath::MONEY_SCALE);
            $totalCost = DecimalMath::addMoney($totalCost, $lineVal);
            $consumed[] = ['lot_id' => (int) $lot->id, 'qty' => $take, 'unit_cost' => $cost];
            $remainingToTake = DecimalMath::subQty($remainingToTake, $take);
        }

        if (DecimalMath::isPositive($remainingToTake) && ! $allowUnlottedLegacy) {
            throw ValidationException::withMessages([
                'quantity' => ['الكمية المطلوبة أكبر من رصيد دفعات التوالف المسجلة'],
            ]);
        }

        $weighted = DecimalMath::isPositive($needed)
            ? DecimalMath::costPerUnit($totalCost, $needed)
            : '0.0000';

        return [
            'total_cost' => $totalCost,
            'weighted_unit_cost' => $weighted,
            'consumed' => $consumed,
        ];
    }

    public function receiveLot(
        int $itemId,
        string $sourceType,
        int $sourceId,
        string $quantity,
        string $unitCost,
        string $receivedDate,
        ?string $notes = null,
    ): DamagedStockLot {
        $safeQty = DecimalMath::qty($quantity);

        return DamagedStockLot::query()->create([
            'item_id' => $itemId,
            'source_type' => $sourceType,
            'source_id' => $sourceId,
            'unit_cost' => DecimalMath::cost($unitCost),
            'initial_qty' => $safeQty,
            'remaining_qty' => $safeQty,
            'received_date' => $receivedDate,
            'notes' => $notes,
        ]);
    }

    public function restoreOnCancel(
        int $itemId,
        string $sourceType,
        int $sourceId,
        string $quantity,
        string $unitCost,
        string $receivedDate,
        string $notes,
    ): void {
        $safeQty = DecimalMath::qty($quantity);
        if (! DecimalMath::isPositive($safeQty)) {
            return;
        }

        DamagedStockLot::query()->create([
            'item_id' => $itemId,
            'source_type' => $sourceType,
            'source_id' => $sourceId,
            'unit_cost' => DecimalMath::cost($unitCost),
            'initial_qty' => $safeQty,
            'remaining_qty' => $safeQty,
            'received_date' => $receivedDate,
            'notes' => $notes,
        ]);
    }
}
