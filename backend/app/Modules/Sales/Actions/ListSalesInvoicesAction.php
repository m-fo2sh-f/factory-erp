<?php

declare(strict_types=1);

namespace App\Modules\Sales\Actions;

use App\Modules\Sales\Models\SalesInvoice;
use App\Support\Db\SqlLikeEscaper;
use App\Support\Math\DecimalMath;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;

final class ListSalesInvoicesAction
{
    /**
     * @param  array<string, mixed>  $filters
     * @return array{paginator: LengthAwarePaginator<int, SalesInvoice>, summary: array{posted_count: int, cancelled_count: int, total_posted_amount: string, total_cogs: string}}
     */
    public function execute(array $filters): array
    {
        $baseQuery = SalesInvoice::query();
        $this->applySharedFilters($baseQuery, $filters);

        $listQuery = (clone $baseQuery)
            ->with(['trader:id,name,phone', 'items.item:id,code,name,unit'])
            ->orderByDesc('invoice_date')
            ->orderByDesc('id');

        if (! empty($filters['status'])) {
            $listQuery->where('status', (string) $filters['status']);
        }

        $perPage = min(max((int) ($filters['per_page'] ?? 25), 1), 100);
        $paginator = $listQuery->paginate($perPage);

        $postedBase = (clone $baseQuery)->where('status', 'posted');
        $postedTotals = (clone $postedBase)->pluck('total_amount')->map(static fn (mixed $v): string => (string) $v);
        $postedCogs = (clone $postedBase)->pluck('total_cogs')->map(static fn (mixed $v): string => (string) $v);

        return [
            'paginator' => $paginator,
            'summary' => [
                'posted_count' => (clone $postedBase)->count(),
                'cancelled_count' => (clone $baseQuery)->where('status', 'cancelled')->count(),
                'total_posted_amount' => DecimalMath::sumMoney($postedTotals),
                'total_cogs' => DecimalMath::sumMoney($postedCogs),
            ],
        ];
    }

    /**
     * @param  Builder<SalesInvoice>  $query
     * @param  array<string, mixed>  $filters
     */
    private function applySharedFilters(Builder $query, array $filters): void
    {
        if (! empty($filters['party_id'])) {
            $query->where('party_id', (int) $filters['party_id']);
        }
        if (! empty($filters['from'])) {
            $query->where('invoice_date', '>=', (string) $filters['from']);
        }
        if (! empty($filters['to'])) {
            $query->where('invoice_date', '<=', (string) $filters['to']);
        }
        if (! empty($filters['search'])) {
            $pattern = SqlLikeEscaper::contains((string) $filters['search']);
            $query->where(static function ($sub) use ($pattern): void {
                $sub->whereRaw("invoice_number LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereHas('trader', static function ($partyQuery) use ($pattern): void {
                        $partyQuery->whereRaw("name LIKE ? ESCAPE '!'", [$pattern]);
                    });
            });
        }
    }
}
