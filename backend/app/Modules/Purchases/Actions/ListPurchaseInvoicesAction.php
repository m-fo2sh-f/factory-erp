<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Actions;

use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Support\Db\SqlLikeEscaper;
use App\Support\Math\DecimalMath;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;

final class ListPurchaseInvoicesAction
{
    /**
     * @param  array<string, mixed>  $filters
     * @return array{paginator: LengthAwarePaginator<int, PurchaseInvoice>, summary: array{posted_count: int, cancelled_count: int, total_posted_amount: string}}
     */
    public function execute(array $filters): array
    {
        $baseQuery = PurchaseInvoice::query();
        $this->applySharedFilters($baseQuery, $filters);

        $listQuery = (clone $baseQuery)
            ->with(['supplier:id,name,phone', 'items.item:id,code,name,unit,type'])
            ->orderByDesc('invoice_date')
            ->orderByDesc('id');

        if (! empty($filters['status'])) {
            $listQuery->where('status', (string) $filters['status']);
        }

        $perPage = min(max((int) ($filters['per_page'] ?? 25), 1), 100);
        $paginator = $listQuery->paginate($perPage);

        $postedCount = (clone $baseQuery)->where('status', 'posted')->count();
        $cancelledCount = (clone $baseQuery)->where('status', 'cancelled')->count();
        $postedTotals = (clone $baseQuery)
            ->where('status', 'posted')
            ->pluck('total_amount')
            ->map(static fn (mixed $v): string => (string) $v);

        return [
            'paginator' => $paginator,
            'summary' => [
                'posted_count' => $postedCount,
                'cancelled_count' => $cancelledCount,
                'total_posted_amount' => DecimalMath::sumMoney($postedTotals),
            ],
        ];
    }

    /**
     * @param  Builder<PurchaseInvoice>  $query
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
                    ->orWhereRaw("supplier_invoice_ref LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereHas('supplier', static function ($partyQuery) use ($pattern): void {
                        $partyQuery->whereRaw("name LIKE ? ESCAPE '!'", [$pattern]);
                    });
            });
        }
    }
}
