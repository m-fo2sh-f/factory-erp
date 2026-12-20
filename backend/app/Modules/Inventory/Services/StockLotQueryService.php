<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Services;

use App\Modules\Inventory\Contracts\StockLotQueryInterface;
use App\Modules\Inventory\Models\StockLot;
use App\Modules\Inventory\Models\StockMovement;
use App\Support\Math\DecimalMath;

final class StockLotQueryService implements StockLotQueryInterface
{
    /**
     * @return list<array{
     *     id: int,
     *     party_id: ?int,
     *     supplier_name: ?string,
     *     source_type: string,
     *     rolls_count: ?int,
     *     unit_cost: string,
     *     initial_qty: string,
     *     remaining_qty: string,
     *     received_date: string,
     *     notes: ?string,
     * }>
     */
    public function getActiveLotsForItem(int $itemId): array
    {
        return StockLot::query()
            ->with('supplier:id,name')
            ->where('item_id', $itemId)
            ->where('remaining_qty', '>', 0)
            ->orderBy('received_date')
            ->orderBy('id')
            ->get()
            ->map(static fn (StockLot $lot): array => [
                'id' => $lot->id,
                'party_id' => $lot->party_id !== null ? (int) $lot->party_id : null,
                'supplier_name' => $lot->supplier?->name,
                'source_type' => $lot->source_type,
                'rolls_count' => $lot->rolls_count,
                'unit_cost' => DecimalMath::cost((string) $lot->unit_cost),
                'initial_qty' => DecimalMath::qty((string) $lot->initial_qty),
                'remaining_qty' => DecimalMath::qty((string) $lot->remaining_qty),
                'received_date' => $lot->received_date->format('Y-m-d'),
                'notes' => $lot->notes,
            ])
            ->values()
            ->all();
    }

    public function hasItemHistory(int $itemId): bool
    {
        return StockLot::query()->where('item_id', $itemId)->exists()
            || StockMovement::query()->where('item_id', $itemId)->exists();
    }
}
