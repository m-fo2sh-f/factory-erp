<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Services;

use App\Modules\Inventory\Models\StockLot;
use App\Modules\Inventory\Models\StockLotAllocation;
use App\Support\Math\DecimalMath;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

final class StockLotAllocator
{
    /**
     * @return array{total_cost: string, allocations: list<array{stock_lot_id: int, quantity: string, unit_cost: string}>}
     */
    public function allocate(
        int $itemId,
        string $quantity,
        string $allocatableType,
        int $allocatableId,
        ?int $preferredLotId = null,
    ): array {
        $needed = DecimalMath::qty($quantity);
        if (! DecimalMath::isPositive($needed)) {
            throw ValidationException::withMessages([
                'quantity' => ['الكمية المطلوبة يجب أن تكون أكبر من صفر'],
            ]);
        }

        // Lock candidate lots strictly ordered by id ASC to eliminate InnoDB deadlocks.
        $lots = StockLot::query()
            ->where('item_id', $itemId)
            ->where('remaining_qty', '>', 0)
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        if ($preferredLotId !== null && ! $lots->contains('id', $preferredLotId)) {
            throw ValidationException::withMessages([
                'preferred_lot_id' => ['الدفعة المحددة غير متوفرة لهذا الصنف أو نفد رصيدها'],
            ]);
        }

        $orderedLots = $lots->sort(function (StockLot $a, StockLot $b) use ($preferredLotId): int {
            $aPref = $preferredLotId !== null && $a->id === $preferredLotId ? 0 : 1;
            $bPref = $preferredLotId !== null && $b->id === $preferredLotId ? 0 : 1;
            if ($aPref !== $bPref) {
                return $aPref <=> $bPref;
            }

            $dateCmp = strcmp($a->received_date->format('Y-m-d'), $b->received_date->format('Y-m-d'));

            return $dateCmp !== 0 ? $dateCmp : ($a->id <=> $b->id);
        });

        $remainingNeeded = $needed;
        $allocations = [];
        $lineCosts = [];

        foreach ($orderedLots as $lot) {
            if (DecimalMath::isZero($remainingNeeded)) {
                break;
            }

            $available = DecimalMath::qty((string) $lot->remaining_qty);
            $take = DecimalMath::min($remainingNeeded, $available, DecimalMath::QTY_SCALE);
            if (! DecimalMath::isPositive($take)) {
                continue;
            }

            $unitCost = DecimalMath::cost((string) $lot->unit_cost);
            $lot->update([
                'remaining_qty' => DecimalMath::subQty($available, $take),
            ]);

            StockLotAllocation::query()->create([
                'allocatable_type' => $allocatableType,
                'allocatable_id' => $allocatableId,
                'stock_lot_id' => $lot->id,
                'quantity' => $take,
                'unit_cost' => $unitCost,
                'created_at' => now(),
            ]);

            $allocations[] = [
                'stock_lot_id' => $lot->id,
                'quantity' => $take,
                'unit_cost' => $unitCost,
            ];
            $lineCosts[] = DecimalMath::mul($take, $unitCost, 8);
            $remainingNeeded = DecimalMath::subQty($remainingNeeded, $take);
        }

        if (DecimalMath::isPositive($remainingNeeded)) {
            throw ValidationException::withMessages([
                'quantity' => ['الرصيد المتاح في دفعات المخزن لا يكفي للكمية المطلوبة'],
            ]);
        }

        return [
            'total_cost' => DecimalMath::sum($lineCosts, DecimalMath::MONEY_SCALE),
            'allocations' => $allocations,
        ];
    }

    /**
     * Strictly allocates from ONE exact StockLot — NEVER falls back to any other lot or supplier.
     *
     * @return array{total_cost: string, allocations: list<array{stock_lot_id: int, quantity: string, unit_cost: string}>}
     */
    public function allocateStrictLot(
        int $itemId,
        int $lotId,
        string $quantity,
        string $allocatableType,
        int $allocatableId,
    ): array {
        $needed = DecimalMath::qty($quantity);
        if (! DecimalMath::isPositive($needed)) {
            throw ValidationException::withMessages([
                'quantity' => ['الكمية المطلوبة يجب أن تكون أكبر من صفر'],
            ]);
        }

        /** @var StockLot|null $lot */
        $lot = StockLot::query()
            ->where('id', $lotId)
            ->where('item_id', $itemId)
            ->lockForUpdate()
            ->first();

        if ($lot === null) {
            throw ValidationException::withMessages([
                'original_lot_id' => ['الدفعة المحددة غير موجودة أو لا تخص هذا الصنف'],
            ]);
        }

        $available = DecimalMath::qty((string) $lot->remaining_qty);
        if (DecimalMath::lt($available, $needed)) {
            throw ValidationException::withMessages([
                'quantity' => ["المتبقي الفعلي في هذه الدفعة هو {$available} فقط — ممنوع السحب من دفعة مورد آخر"],
            ]);
        }

        $unitCost = DecimalMath::cost((string) $lot->unit_cost);
        $lot->update([
            'remaining_qty' => DecimalMath::subQty($available, $needed),
        ]);

        StockLotAllocation::query()->create([
            'allocatable_type' => $allocatableType,
            'allocatable_id' => $allocatableId,
            'stock_lot_id' => $lot->id,
            'quantity' => $needed,
            'unit_cost' => $unitCost,
            'created_at' => now(),
        ]);

        return [
            'total_cost' => DecimalMath::mul($needed, $unitCost, DecimalMath::MONEY_SCALE),
            'allocations' => [[
                'stock_lot_id' => $lot->id,
                'quantity' => $needed,
                'unit_cost' => $unitCost,
            ]],
        ];
    }

    /**
     * @return list<array{stock_lot_id: int, quantity: string, unit_cost: string}>
     */
    public function restore(int $expectedItemId, string $allocatableType, int $allocatableId, bool $requireAllocations = false): array
    {
        $rows = StockLotAllocation::query()
            ->where('allocatable_type', $allocatableType)
            ->where('allocatable_id', $allocatableId)
            ->orderBy('stock_lot_id')
            ->get();

        if ($rows->isEmpty()) {
            if ($requireAllocations) {
                throw ValidationException::withMessages([
                    'allocations' => ['تعذر إيجاد تخصيصات الدفعات الأصلية للمستند — تم رفض الإلغاء لمنع تغيير الحالة بدون استرجاع المخزون'],
                ]);
            }

            return [];
        }

        $lotIds = $rows->pluck('stock_lot_id')->unique()->sort()->values()->all();
        $lots = StockLot::query()
            ->whereIn('id', $lotIds)
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->keyBy('id');

        $restored = [];
        foreach ($rows as $row) {
            /** @var StockLot|null $lot */
            $lot = $lots->get($row->stock_lot_id);
            if ($lot === null || (int) $lot->item_id !== $expectedItemId) {
                throw new InvalidArgumentException('تخصيص الدفعة لا يطابق الصنف المطلوب استرجاعه.');
            }

            $qty = DecimalMath::qty((string) $row->quantity);
            $newRemaining = DecimalMath::addQty((string) $lot->remaining_qty, $qty);
            $initialQty = DecimalMath::qty((string) $lot->initial_qty);

            if (DecimalMath::gt($newRemaining, $initialQty)) {
                throw new InvalidArgumentException('لا يمكن استرجاع كمية تتجاوز الرصيد الأصلي للدفعة.');
            }

            $lot->update([
                'remaining_qty' => $newRemaining,
            ]);

            $restored[] = [
                'stock_lot_id' => $lot->id,
                'quantity' => $qty,
                'unit_cost' => DecimalMath::cost((string) $row->unit_cost),
            ];
        }

        return $restored;
    }
}
