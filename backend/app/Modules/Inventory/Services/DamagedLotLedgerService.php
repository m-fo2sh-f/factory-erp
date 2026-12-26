<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Services;

use App\Modules\Inventory\Models\DamagedStockLot;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Tracks damaged / second-grade stock lots FIFO with exact per-operation allocations
 * so second-grade sales, repairs, write-offs, and cancellations NEVER lose unit cost
 * identity or silently fall back to 0.00.
 */
final class DamagedLotLedgerService
{
    /**
     * @return array{total_cost: string, weighted_unit_cost: string, consumed: list<array{lot_id: int, qty: string, unit_cost: string}>}
     */
    public function consumeFifo(
        int $itemId,
        string $quantity,
        ?string $allocatableType = null,
        ?int $allocatableId = null,
    ): array {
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

        $exactAvailable = '0.000';
        foreach ($lots as $l) {
            $exactAvailable = DecimalMath::addQty($exactAvailable, (string) $l->remaining_qty);
        }

        if (DecimalMath::lt($exactAvailable, $needed)) {
            throw ValidationException::withMessages([
                'quantity' => ["الرصيد الموثّق في دفعات التوالف هو {$exactAvailable} فقط — لا يمكن سحب كمية غير مرتبطة بدفعة تكلفة"],
            ]);
        }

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

            if ($allocatableType !== null && $allocatableId !== null) {
                DB::table('damaged_stock_allocations')->insert([
                    'allocatable_type' => $allocatableType,
                    'allocatable_id' => $allocatableId,
                    'damaged_stock_lot_id' => (int) $lot->id,
                    'quantity' => $take,
                    'unit_cost' => $cost,
                    'created_at' => now(),
                ]);
            }

            $remainingToTake = DecimalMath::subQty($remainingToTake, $take);
        }

        $weighted = DecimalMath::costPerUnit($totalCost, $needed);

        return [
            'total_cost' => $totalCost,
            'weighted_unit_cost' => $weighted,
            'consumed' => $consumed,
        ];
    }

    /**
     * Restores the exact previously-allocated damaged lots and preserves their original unit_cost.
     */
    public function restoreAllocations(string $allocatableType, int $allocatableId): string
    {
        $rows = DB::table('damaged_stock_allocations')
            ->where('allocatable_type', $allocatableType)
            ->where('allocatable_id', $allocatableId)
            ->orderBy('damaged_stock_lot_id')
            ->get();

        if ($rows->isEmpty()) {
            return '0.0000';
        }

        $lotIds = $rows->pluck('damaged_stock_lot_id')->unique()->sort()->values()->all();
        $lots = DamagedStockLot::query()
            ->whereIn('id', $lotIds)
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->keyBy('id');

        $totalCost = '0.00';
        $totalQty = '0.000';

        foreach ($rows as $row) {
            /** @var DamagedStockLot|null $lot */
            $lot = $lots->get((int) $row->damaged_stock_lot_id);
            if ($lot === null) {
                continue;
            }
            $qty = DecimalMath::qty((string) $row->quantity);
            $newRem = DecimalMath::addQty((string) $lot->remaining_qty, $qty);
            if (DecimalMath::gt($newRem, (string) $lot->initial_qty)) {
                throw ValidationException::withMessages([
                    'quantity' => ['لا يمكن استرجاع كمية تالف تتجاوز رصيد الدفعة الأصلية'],
                ]);
            }
            $lot->update(['remaining_qty' => $newRem]);
            $cost = DecimalMath::cost((string) $row->unit_cost);
            $totalCost = DecimalMath::addMoney($totalCost, DecimalMath::mul($qty, $cost, DecimalMath::MONEY_SCALE));
            $totalQty = DecimalMath::addQty($totalQty, $qty);
        }

        return DecimalMath::isPositive($totalQty)
            ? DecimalMath::costPerUnit($totalCost, $totalQty)
            : '0.0000';
    }

    public function receiveLot(
        int $itemId,
        string $sourceType,
        int $sourceId,
        string $quantity,
        string $unitCost,
        string $receivedDate,
        ?int $returnItemId = null,
        ?string $notes = null,
    ): DamagedStockLot {
        $safeQty = DecimalMath::qty($quantity);

        return DamagedStockLot::query()->create([
            'item_id' => $itemId,
            'source_type' => $sourceType,
            'source_id' => $sourceId,
            'return_item_id' => $returnItemId,
            'unit_cost' => DecimalMath::cost($unitCost),
            'initial_qty' => $safeQty,
            'remaining_qty' => $safeQty,
            'received_date' => $receivedDate,
            'notes' => $notes,
        ]);
    }
}
