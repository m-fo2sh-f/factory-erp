<?php

declare(strict_types=1);

namespace App\Modules\Analytics\Controllers;

use App\Modules\Catalog\Models\Item;
use App\Modules\Expenses\Models\Expense;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Models\Payment;
use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Sales\Models\SalesInvoice;
use App\Support\Http\ApiResponse;
use App\Support\Math\DecimalMath;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AnalyticsSummaryController
{
    public function __invoke(Request $request): JsonResponse
    {
        $from = is_string($request->query('from')) && $request->query('from') !== ''
            ? $request->query('from')
            : now()->startOfMonth()->toDateString();
        $to = is_string($request->query('to')) && $request->query('to') !== ''
            ? $request->query('to')
            : now()->toDateString();

        $grossSales = DecimalMath::sumMoney(
            SalesInvoice::query()->where('status', 'posted')->whereBetween('invoice_date', [$from, $to])->pluck('total_amount')->map(static fn ($v): string => (string) $v),
        );
        $salesCogs = DecimalMath::sumMoney(
            SalesInvoice::query()->where('status', 'posted')->whereBetween('invoice_date', [$from, $to])->pluck('total_cogs')->map(static fn ($v): string => (string) $v),
        );
        $salesReturns = DecimalMath::sumMoney(
            ReturnDocument::query()->where('type', 'sales_return')->where('status', 'posted')->whereBetween('return_date', [$from, $to])->pluck('total_amount')->map(static fn ($v): string => (string) $v),
        );

        $grossPurchases = DecimalMath::sumMoney(
            PurchaseInvoice::query()->where('status', 'posted')->whereBetween('invoice_date', [$from, $to])->pluck('total_amount')->map(static fn ($v): string => (string) $v),
        );
        $purchaseReturns = DecimalMath::sumMoney(
            ReturnDocument::query()->where('type', 'purchase_return')->where('status', 'posted')->whereBetween('return_date', [$from, $to])->pluck('total_amount')->map(static fn ($v): string => (string) $v),
        );

        $expenses = DecimalMath::sumMoney(
            Expense::query()->where('status', 'posted')->whereBetween('expense_date', [$from, $to])->pluck('amount')->map(static fn ($v): string => (string) $v),
        );

        $netSales = DecimalMath::subMoney($grossSales, $salesReturns);
        $netPurchases = DecimalMath::subMoney($grossPurchases, $purchaseReturns);
        $grossProfit = DecimalMath::subMoney($netSales, $salesCogs);
        $netProfit = DecimalMath::subMoney($grossProfit, $expenses);

        $receivables = DecimalMath::sumMoney(
            Party::query()->where('type', 'trader')->where('current_balance', '>', 0)->pluck('current_balance')->map(static fn ($v): string => (string) $v),
        );
        $payables = DecimalMath::sumMoney(
            Party::query()->where('type', 'supplier')->where('current_balance', '>', 0)->pluck('current_balance')->map(static fn ($v): string => (string) $v),
        );

        $lowStockItems = Item::query()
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

        return ApiResponse::success([
            'from' => $from,
            'to' => $to,
            'gross_sales' => $grossSales,
            'sales_returns' => $salesReturns,
            'net_sales' => $netSales,
            'gross_purchases' => $grossPurchases,
            'purchase_returns' => $purchaseReturns,
            'net_purchases' => $netPurchases,
            'expenses' => $expenses,
            'cogs' => $salesCogs,
            'gross_profit' => $grossProfit,
            'net_profit' => $netProfit,
            'receivables' => $receivables,
            'payables' => $payables,
            'low_stock_items' => $lowStockItems,
            'pending_cheques' => $pendingCheques,
        ]);
    }
}
