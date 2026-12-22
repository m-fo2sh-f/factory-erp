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

        // Exact MySQL DECIMAL fixed-point aggregates (zero PHP row hydration)
        $salesAgg = SalesInvoice::query()
            ->where('status', 'posted')
            ->whereBetween('invoice_date', [$from, $to])
            ->selectRaw('COALESCE(SUM(total_amount), 0) AS gross_sales, COALESCE(SUM(total_cogs), 0) AS total_cogs')
            ->first();

        $returnsAgg = ReturnDocument::query()
            ->where('status', 'posted')
            ->whereBetween('return_date', [$from, $to])
            ->selectRaw("
                COALESCE(SUM(CASE WHEN type = 'sales_return' THEN total_amount ELSE 0 END), 0) AS sales_returns,
                COALESCE(SUM(CASE WHEN type = 'purchase_return' THEN total_amount ELSE 0 END), 0) AS purchase_returns
            ")
            ->first();

        $purchasesAgg = PurchaseInvoice::query()
            ->where('status', 'posted')
            ->whereBetween('invoice_date', [$from, $to])
            ->selectRaw('COALESCE(SUM(total_amount), 0) AS gross_purchases')
            ->first();

        $expensesAgg = Expense::query()
            ->where('status', 'posted')
            ->whereBetween('expense_date', [$from, $to])
            ->selectRaw('COALESCE(SUM(amount), 0) AS total_expenses')
            ->first();

        $balancesAgg = Party::query()
            ->where('current_balance', '>', 0)
            ->selectRaw("
                COALESCE(SUM(CASE WHEN type = 'trader' THEN current_balance ELSE 0 END), 0) AS receivables,
                COALESCE(SUM(CASE WHEN type = 'supplier' THEN current_balance ELSE 0 END), 0) AS payables
            ")
            ->first();

        $grossSales = DecimalMath::money((string) ($salesAgg?->gross_sales ?? '0'));
        $salesCogs = DecimalMath::money((string) ($salesAgg?->total_cogs ?? '0'));
        $salesReturns = DecimalMath::money((string) ($returnsAgg?->sales_returns ?? '0'));
        $grossPurchases = DecimalMath::money((string) ($purchasesAgg?->gross_purchases ?? '0'));
        $purchaseReturns = DecimalMath::money((string) ($returnsAgg?->purchase_returns ?? '0'));
        $expenses = DecimalMath::money((string) ($expensesAgg?->total_expenses ?? '0'));

        $netSales = DecimalMath::subMoney($grossSales, $salesReturns);
        $netPurchases = DecimalMath::subMoney($grossPurchases, $purchaseReturns);
        $grossProfit = DecimalMath::subMoney($netSales, $salesCogs);
        $netProfit = DecimalMath::subMoney($grossProfit, $expenses);

        $receivables = DecimalMath::money((string) ($balancesAgg?->receivables ?? '0'));
        $payables = DecimalMath::money((string) ($balancesAgg?->payables ?? '0'));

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
