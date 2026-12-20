<?php

declare(strict_types=1);

namespace App\Modules\Parties\Actions;

use App\Modules\Parties\Models\Party;
use App\Support\Db\SqlLikeEscaper;
use App\Support\Math\DecimalMath;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;

final class ListPartiesAction
{
    /**
     * @param  array{type?: ?string, supplier_category?: ?string, search?: ?string, active_only?: bool, per_page?: int}  $filters
     * @return array{paginator: LengthAwarePaginator<int, Party>, summary: array{total_traders_balance: string, total_suppliers_balance: string}}
     */
    public function execute(array $filters): array
    {
        $query = Party::query()->orderBy('name');

        if (! empty($filters['type'])) {
            $query->where('type', $filters['type']);
        }

        if (! empty($filters['supplier_category'])) {
            $query->where('supplier_category', $filters['supplier_category']);
        }

        if (! empty($filters['active_only'])) {
            $query->where('is_active', true);
        }

        if (isset($filters['search']) && trim($filters['search']) !== '') {
            $pattern = SqlLikeEscaper::contains($filters['search']);
            $query->where(function ($sub) use ($pattern): void {
                $sub->whereRaw("name LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("phone LIKE ? ESCAPE '!'", [$pattern]);
            });
        }

        $perPage = min(max((int) ($filters['per_page'] ?? 25), 1), 100);
        $paginator = $query->paginate($perPage);

        $tradersBalances = Party::query()->where('type', 'trader')->pluck('current_balance')->map(fn ($v) => (string) $v);
        $suppliersBalances = Party::query()->where('type', 'supplier')->pluck('current_balance')->map(fn ($v) => (string) $v);

        return [
            'paginator' => $paginator,
            'summary' => [
                'total_traders_balance' => DecimalMath::sumMoney($tradersBalances),
                'total_suppliers_balance' => DecimalMath::sumMoney($suppliersBalances),
            ],
        ];
    }
}
