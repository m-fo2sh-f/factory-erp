<?php

declare(strict_types=1);

namespace App\Modules\Analytics\Services;

use App\Modules\Catalog\Models\Item;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Models\Payment;
use App\Support\Math\DecimalMath;

final class DashboardOverviewService
{
    /**
     * Non-summary operational widgets that stay visible on the dashboard without unlocking KPIs.
     *
     * @return array{
     *     low_stock_items: list<array<string, mixed>>,
     *     pending_cheques: list<array<string, mixed>>,
     *     top_creditors: list<array<string, mixed>>,
     *     top_debtors: list<array<string, mixed>>,
     * }
     */
    public function getOverview(): array
    {
        $lowStockItems = Item::query()
            ->select(['id', 'name', 'unit', 'current_stock', 'min_stock'])
            ->where('is_active', true)
            ->where('min_stock', '>', 0)
            ->whereColumn('current_stock', '<=', 'min_stock')
            ->orderBy('name')
            ->limit(20)
            ->get()
            ->map(static fn (Item $i): array => [
                'id' => $i->id,
                'name' => $i->name,
                'unit' => $i->unit,
                'current_stock' => DecimalMath::qty((string) $i->current_stock),
                'min_stock' => DecimalMath::qty((string) $i->min_stock),
            ])->values()->all();

        $pendingCheques = Payment::query()
            ->select(['id', 'payment_number', 'party_id', 'amount', 'cheque_number', 'due_date'])
            ->with('party:id,name,type')
            ->where('status', 'pending')
            ->where('method', 'cheque')
            ->orderBy('due_date')
            ->limit(20)
            ->get()
            ->map(static fn (Payment $p): array => [
                'id' => $p->id,
                'payment_number' => $p->payment_number,
                'party_id' => $p->party_id,
                'party_name' => $p->party->name,
                'party_type' => $p->party->type,
                'amount' => DecimalMath::money((string) $p->amount),
                'cheque_number' => $p->cheque_number,
                'due_date' => $p->due_date?->format('Y-m-d'),
            ])->values()->all();

        $topCreditors = Party::query()
            ->select(['id', 'name', 'phone', 'current_balance'])
            ->where('type', 'supplier')
            ->where('current_balance', '>', 0)
            ->orderByDesc('current_balance')
            ->orderBy('id')
            ->limit(5)
            ->get()
            ->map(static fn (Party $p): array => [
                'id' => $p->id,
                'name' => $p->name,
                'phone' => $p->phone,
                'current_balance' => DecimalMath::money((string) $p->current_balance),
            ])->values()->all();

        $topDebtors = Party::query()
            ->select(['id', 'name', 'phone', 'current_balance'])
            ->where('type', 'trader')
            ->where('current_balance', '>', 0)
            ->orderByDesc('current_balance')
            ->orderBy('id')
            ->limit(5)
            ->get()
            ->map(static fn (Party $p): array => [
                'id' => $p->id,
                'name' => $p->name,
                'phone' => $p->phone,
                'current_balance' => DecimalMath::money((string) $p->current_balance),
            ])->values()->all();

        return [
            'low_stock_items' => $lowStockItems,
            'pending_cheques' => $pendingCheques,
            'top_creditors' => $topCreditors,
            'top_debtors' => $topDebtors,
        ];
    }
}
