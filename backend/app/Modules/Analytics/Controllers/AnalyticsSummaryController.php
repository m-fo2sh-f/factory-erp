<?php

declare(strict_types=1);

namespace App\Modules\Analytics\Controllers;

use App\Modules\Catalog\Models\Item;
use App\Modules\Expenses\Models\Expense;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Models\Payment;
use App\Modules\Production\Models\ShopFloorIssueItem;
use App\Modules\Production\Models\StockAdjustment;
use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Returns\Models\ReturnItem;
use App\Modules\Sales\Models\SalesInvoice;
use App\Support\Http\ApiResponse;
use App\Support\Math\DecimalMath;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AnalyticsSummaryController
{
    public function __invoke(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ], [
            'from.date_format' => 'صيغة تاريخ البداية غير صحيحة',
            'to.date_format' => 'صيغة تاريخ النهاية غير صحيحة',
            'to.after_or_equal' => 'تاريخ النهاية يجب أن يكون بعد أو يساوي تاريخ البداية',
        ]);

        $from = isset($validated['from']) && $validated['from'] !== ''
            ? (string) $validated['from']
            : now()->startOfMonth()->toDateString();
        $to = isset($validated['to']) && $validated['to'] !== ''
            ? (string) $validated['to']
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

        // Reverse COGS ONLY for good-condition sales returns that re-entered sellable stock
        $goodReturnCogsAgg = ReturnItem::query()
            ->join('returns', 'returns.id', '=', 'return_items.return_id')
            ->where('returns.status', 'posted')
            ->where('returns.type', 'sales_return')
            ->where('return_items.condition', 'good')
            ->whereBetween('returns.return_date', [$from, $to])
            ->selectRaw('COALESCE(SUM(return_items.cogs_amount), 0) AS good_return_cogs')
            ->first();

        // Settlement discounts recorded in payments (kind = 'discount')
        $discountsAgg = Payment::query()
            ->where('status', 'cleared')
            ->where('kind', 'discount')
            ->whereBetween('payment_date', [$from, $to])
            ->selectRaw("
                COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE 0 END), 0) AS sales_discounts,
                COALESCE(SUM(CASE WHEN direction = 'out' THEN amount ELSE 0 END), 0) AS purchase_discounts
            ")
            ->first();

        // Indirect material consumption (shop-floor thread/supply issues)
        $shopFloorAgg = ShopFloorIssueItem::query()
            ->join('shop_floor_issues', 'shop_floor_issues.id', '=', 'shop_floor_issue_items.shop_floor_issue_id')
            ->where('shop_floor_issues.status', 'posted')
            ->whereBetween('shop_floor_issues.issue_date', [$from, $to])
            ->selectRaw('COALESCE(SUM(shop_floor_issue_items.total_cost), 0) AS total_cost')
            ->first();

        // Net inventory shrinkage/loss from count corrections & damaged write-offs.
        // Repairing damaged returns back into healthy stock recovers previously expensed cost (zero double counting).
        $adjustmentsAgg = StockAdjustment::query()
            ->where('status', 'posted')
            ->whereIn('adjustment_type', ['count_correction', 'damaged_writeoff', 'repair_to_normal'])
            ->whereBetween('adjustment_date', [$from, $to])
            ->selectRaw("
                COALESCE(SUM(CASE
                    WHEN adjustment_type = 'damaged_writeoff' THEN total_cost
                    WHEN adjustment_type = 'repair_to_normal' THEN -total_cost
                    WHEN adjustment_type = 'count_correction' AND diff_qty < 0 THEN total_cost
                    WHEN adjustment_type = 'count_correction' AND diff_qty > 0 THEN -total_cost
                    ELSE 0
                END), 0) AS net_shrinkage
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
            ->selectRaw("
                COALESCE(SUM(CASE WHEN type = 'trader' AND current_balance > 0 THEN current_balance ELSE 0 END), 0) AS receivables,
                COALESCE(SUM(CASE WHEN type = 'supplier' AND current_balance > 0 THEN current_balance ELSE 0 END), 0) AS payables,
                COALESCE(SUM(CASE WHEN type = 'trader' AND current_balance < 0 THEN -current_balance ELSE 0 END), 0) AS trader_advances,
                COALESCE(SUM(CASE WHEN type = 'supplier' AND current_balance < 0 THEN -current_balance ELSE 0 END), 0) AS supplier_advances
            ")
            ->first();

        $grossSales = DecimalMath::money((string) ($salesAgg?->gross_sales ?? '0'));
        $salesCogs = DecimalMath::money((string) ($salesAgg?->total_cogs ?? '0'));
        $goodReturnCogs = DecimalMath::money((string) ($goodReturnCogsAgg?->good_return_cogs ?? '0'));
        $salesReturns = DecimalMath::money((string) ($returnsAgg?->sales_returns ?? '0'));
        $salesDiscounts = DecimalMath::money((string) ($discountsAgg?->sales_discounts ?? '0'));
        $purchaseDiscounts = DecimalMath::money((string) ($discountsAgg?->purchase_discounts ?? '0'));
        $grossPurchases = DecimalMath::money((string) ($purchasesAgg?->gross_purchases ?? '0'));
        $purchaseReturns = DecimalMath::money((string) ($returnsAgg?->purchase_returns ?? '0'));
        $expenses = DecimalMath::money((string) ($expensesAgg?->total_expenses ?? '0'));
        $shopFloorCost = DecimalMath::money((string) ($shopFloorAgg?->total_cost ?? '0'));
        $shrinkageCost = DecimalMath::money((string) ($adjustmentsAgg?->net_shrinkage ?? '0'));

        $netSales = DecimalMath::subMoney(DecimalMath::subMoney($grossSales, $salesReturns), $salesDiscounts);
        $netPurchases = DecimalMath::subMoney(DecimalMath::subMoney($grossPurchases, $purchaseReturns), $purchaseDiscounts);
        $netCogs = DecimalMath::subMoney($salesCogs, $goodReturnCogs);
        $grossProfit = DecimalMath::subMoney($netSales, $netCogs);
        $operatingDeductions = DecimalMath::sumMoney([$expenses, $shopFloorCost, $shrinkageCost]);
        $netProfit = DecimalMath::subMoney($grossProfit, $operatingDeductions);

        $receivables = DecimalMath::money((string) ($balancesAgg?->receivables ?? '0'));
        $payables = DecimalMath::money((string) ($balancesAgg?->payables ?? '0'));
        $traderAdvances = DecimalMath::money((string) ($balancesAgg?->trader_advances ?? '0'));
        $supplierAdvances = DecimalMath::money((string) ($balancesAgg?->supplier_advances ?? '0'));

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

        return ApiResponse::success([
            'from' => $from,
            'to' => $to,
            'gross_sales' => $grossSales,
            'sales_returns' => $salesReturns,
            'sales_discounts' => $salesDiscounts,
            'net_sales' => $netSales,
            'gross_purchases' => $grossPurchases,
            'purchase_returns' => $purchaseReturns,
            'purchase_discounts' => $purchaseDiscounts,
            'net_purchases' => $netPurchases,
            'expenses' => $expenses,
            'shop_floor_issues_cost' => $shopFloorCost,
            'stock_shrinkage_cost' => $shrinkageCost,
            'cogs' => $netCogs,
            'sales_cogs_gross' => $salesCogs,
            'good_return_cogs' => $goodReturnCogs,
            'gross_profit' => $grossProfit,
            'net_profit' => $netProfit,
            'receivables' => $receivables,
            'payables' => $payables,
            'trader_advances' => $traderAdvances,
            'supplier_advances' => $supplierAdvances,
            'low_stock_items' => $lowStockItems,
            'pending_cheques' => $pendingCheques,
            'top_creditors' => $topCreditors,
            'top_debtors' => $topDebtors,
        ]);
    }
}
