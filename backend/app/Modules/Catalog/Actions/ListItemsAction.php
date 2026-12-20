<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Actions;

use App\Modules\Catalog\Models\Item;
use App\Support\Db\SqlLikeEscaper;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;

final class ListItemsAction
{
    /**
     * @param  array{type?: ?string, search?: ?string, low_stock?: bool, active_only?: bool, per_page?: int}  $filters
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
