<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Models\StockLot;
use App\Support\Db\SqlLikeEscaper;
use App\Support\Math\DecimalMath;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;

final class ListItemsAction
{
    /**
     * @param  array{type?: ?string, exclude_type?: ?string, search?: ?string, low_stock?: bool, active_only?: bool, per_page?: int}  $filters
     * @return array{paginator: LengthAwarePaginator<int, Item>, summary: array{total_items: int, low_stock_count: int, fabric_count: int, supply_count: int, finished_count: int}}
     */
    public function execute(array $filters): array
    {
        $query = Item::query()
            ->with('packagingDefaults.supplyItem')
            ->orderBy('name');

        if (! empty($filters['type'])) {
            $query->where('type', $filters['type']);
        }

        if (! empty($filters['exclude_type'])) {
            $query->where('type', '!=', $filters['exclude_type']);
        }

        if (! empty($filters['active_only'])) {
            $query->where('is_active', true);
        }

        if (! empty($filters['low_stock'])) {
            $query->where('is_active', true)
                ->where('min_stock', '>', 0)
                ->whereColumn('current_stock', '<=', 'min_stock');
        }

        if (isset($filters['search']) && trim($filters['search']) !== '') {
            $pattern = SqlLikeEscaper::contains($filters['search']);
            $query->where(function ($sub) use ($pattern): void {
                $sub->whereRaw("name LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("code LIKE ? ESCAPE '!'", [$pattern]);
            });
        }

        $perPage = min(max((int) ($filters['per_page'] ?? 25), 1), 100);
        $paginator = $query->paginate($perPage);

        // Batch-compute weighted average & latest lot cost (zero N+1) so produced items never show misleading 0.00
        $pageItems = $paginator->items();
        $itemIds = array_map(static fn (Item $i): int => (int) $i->id, $pageItems);
        if ($itemIds !== []) {
            $avgRows = StockLot::query()
                ->whereIn('item_id', $itemIds)
                ->where('remaining_qty', '>', 0)
                ->groupBy('item_id')
                ->selectRaw('item_id, SUM(remaining_qty * unit_cost) AS total_val, SUM(remaining_qty) AS total_qty')
                ->get()
                ->keyBy('item_id');

            $latestRows = StockLot::query()
                ->whereIn('item_id', $itemIds)
                ->whereIn('id', function ($sub) use ($itemIds): void {
                    $sub->from('stock_lots')
                        ->selectRaw('MAX(id)')
                        ->whereIn('item_id', $itemIds)
                        ->groupBy('item_id');
                })
                ->get(['item_id', 'unit_cost'])
                ->keyBy('item_id');

            foreach ($pageItems as $item) {
                $avg = $avgRows->get($item->id);
                $weighted = null;
                if ($avg !== null && DecimalMath::isPositive((string) $avg->total_qty)) {
                    $weighted = DecimalMath::costPerUnit((string) $avg->total_val, (string) $avg->total_qty);
                }
                $latest = $latestRows->get($item->id);
                $item->setAttribute('weighted_avg_cost', $weighted);
                $item->setAttribute('latest_lot_cost', $latest !== null ? DecimalMath::cost((string) $latest->unit_cost) : null);
            }
        }

        return [
            'paginator' => $paginator,
            'summary' => [
                'total_items' => Item::query()->count(),
                'low_stock_count' => Item::query()
                    ->where('is_active', true)
                    ->where('min_stock', '>', 0)
                    ->whereColumn('current_stock', '<=', 'min_stock')
                    ->count(),
                'fabric_count' => Item::query()->where('type', 'fabric')->count(),
                'supply_count' => Item::query()->where('type', 'supply')->count(),
                'finished_count' => Item::query()->where('type', 'finished')->count(),
            ],
        ];
    }
}
