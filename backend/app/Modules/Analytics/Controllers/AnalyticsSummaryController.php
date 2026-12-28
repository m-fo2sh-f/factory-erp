<?php

declare(strict_types=1);

namespace App\Modules\Analytics\Controllers;

use App\Modules\Auth\Models\User;
use App\Modules\Catalog\Models\Item;
use App\Modules\Expenses\Models\Expense;
use App\Modules\Factory\Contracts\FactoryContextInterface;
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
use Illuminate\Support\Facades\Cache;

final class AnalyticsSummaryController
{
    public function __invoke(Request $request, FactoryContextInterface $factoryContext): JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user();
        $unlockHeader = trim((string) $request->header('X-Analytics-Unlock', ''));
        $accessToken = $user?->currentAccessToken();
        $accessTokenId = ($accessToken !== null && isset($accessToken->id)) ? (int) $accessToken->id : 0;
        $factoryKey = $factoryContext->key();

        if ($user === null || $unlockHeader === '') {
            return ApiResponse::error('الإحصائيات مقفلة — أدخل كلمة مرور حسابك لإظهارها', 403);
        }

        $cached = Cache::get(UnlockAnalyticsController::cacheKey($factoryKey, (int) $user->id, $accessTokenId, $unlockHeader));
        if (
            ! is_array($cached)
            || ($cached['factory_key'] ?? null) !== $factoryKey
            || (int) ($cached['user_id'] ?? -1) !== (int) $user->id
            || (int) ($cached['token_id'] ?? -1) !== $accessTokenId
            || ! is_string($cached['pw_fp'] ?? null)
            || ! hash_equals((string) $cached['pw_fp'], UnlockAnalyticsController::passwordFingerprint($user))
        ) {
            return ApiResponse::error('انتهت صلاحية فتح الإحصائيات — أدخل كلمة مرور حسابك مرة أخرى', 403);
        }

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

        $periodActive = static function ($q) use ($from, $to): void {
            $q->whereBetween('invoice_date', [$from, $to])
                ->where(static function ($sub): void {
                    $sub->where('status', 'posted')
                        ->orWhere(static function ($c): void {
                            $c->where('status', 'cancelled')->whereNotNull('cancelled_at');
                        });
                });
        };

        // Exact MySQL DECIMAL fixed-point aggregates with period-preserving cancellation reversals.
        // Cancelling a Jan invoice in Feb keeps Jan intact and posts the reversal in Feb.
        $salesAgg = SalesInvoice::query()
            ->where($periodActive)
            ->selectRaw('COALESCE(SUM(total_amount), 0) AS gross_sales, COALESCE(SUM(total_cogs), 0) AS total_cogs')
            ->first();
        $salesCancelAgg = SalesInvoice::query()
            ->where('status', 'cancelled')
            ->whereBetween('cancelled_at', [$from, $to])
            ->selectRaw('COALESCE(SUM(total_amount), 0) AS rev_sales, COALESCE(SUM(total_cogs), 0) AS rev_cogs')
            ->first();

        $returnsAgg = ReturnDocument::query()
            ->whereBetween('return_date', [$from, $to])
            ->where(static function ($sub): void {
                $sub->where('status', 'posted')
                    ->orWhere(static function ($c): void {
                        $c->where('status', 'cancelled')->whereNotNull('cancelled_at');
                    });
            })
            ->selectRaw("
                COALESCE(SUM(CASE WHEN type = 'sales_return' THEN total_amount ELSE 0 END), 0) AS sales_returns,
                COALESCE(SUM(CASE WHEN type = 'purchase_return' THEN total_amount ELSE 0 END), 0) AS purchase_returns
            ")
            ->first();
        $returnsCancelAgg = ReturnDocument::query()
            ->where('status', 'cancelled')
            ->whereBetween('cancelled_at', [$from, $to])
            ->selectRaw("
                COALESCE(SUM(CASE WHEN type = 'sales_return' THEN total_amount ELSE 0 END), 0) AS rev_sales_returns,
                COALESCE(SUM(CASE WHEN type = 'purchase_return' THEN total_amount ELSE 0 END), 0) AS rev_purchase_returns
            ")
            ->first();

        // Reverse COGS ONLY for good-condition sales returns that re-entered sellable stock
        $goodReturnCogsAgg = ReturnItem::query()
            ->join('returns', 'returns.id', '=', 'return_items.return_id')
            ->where('returns.type', 'sales_return')
            ->where('return_items.condition', 'good')
            ->whereBetween('returns.return_date', [$from, $to])
            ->where(static function ($sub): void {
                $sub->where('returns.status', 'posted')
                    ->orWhere(static function ($c): void {
                        $c->where('returns.status', 'cancelled')->whereNotNull('returns.cancelled_at');
                    });
            })
            ->selectRaw('COALESCE(SUM(return_items.cogs_amount), 0) AS good_return_cogs')
            ->first();
        $goodReturnCogsCancelAgg = ReturnItem::query()
            ->join('returns', 'returns.id', '=', 'return_items.return_id')
            ->where('returns.type', 'sales_return')
            ->where('return_items.condition', 'good')
            ->where('returns.status', 'cancelled')
            ->whereBetween('returns.cancelled_at', [$from, $to])
            ->selectRaw('COALESCE(SUM(return_items.cogs_amount), 0) AS rev_good_return_cogs')
            ->first();

        // Settlement discounts recorded in payments (kind = 'discount') with period-preserving cancellation reversals
        $discountsAgg = Payment::query()
            ->where('kind', 'discount')
            ->whereBetween('payment_date', [$from, $to])
            ->where(static function ($sub): void {
                $sub->where('status', 'cleared')
                    ->orWhere(static function ($c): void {
                        $c->where('status', 'cancelled')->whereNotNull('cancelled_at');
                    });
            })
            ->selectRaw("
                COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE 0 END), 0) AS sales_discounts,
                COALESCE(SUM(CASE WHEN direction = 'out' THEN amount ELSE 0 END), 0) AS purchase_discounts
            ")
            ->first();
        $discountsCancelAgg = Payment::query()
            ->where('kind', 'discount')
            ->where('status', 'cancelled')
            ->whereBetween('cancelled_at', [$from, $to])
            ->selectRaw("
                COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE 0 END), 0) AS rev_sales_discounts,
                COALESCE(SUM(CASE WHEN direction = 'out' THEN amount ELSE 0 END), 0) AS rev_purchase_discounts
            ")
            ->first();

        // Indirect material consumption (shop-floor thread/supply issues)
        $shopFloorAgg = ShopFloorIssueItem::query()
            ->join('shop_floor_issues', 'shop_floor_issues.id', '=', 'shop_floor_issue_items.shop_floor_issue_id')
            ->whereBetween('shop_floor_issues.issue_date', [$from, $to])
            ->where(static function ($sub): void {
                $sub->where('shop_floor_issues.status', 'posted')
                    ->orWhere(static function ($c): void {
                        $c->where('shop_floor_issues.status', 'cancelled')->whereNotNull('shop_floor_issues.cancelled_at');
                    });
            })
            ->selectRaw('COALESCE(SUM(shop_floor_issue_items.total_cost), 0) AS total_cost')
            ->first();
        $shopFloorCancelAgg = ShopFloorIssueItem::query()
            ->join('shop_floor_issues', 'shop_floor_issues.id', '=', 'shop_floor_issue_items.shop_floor_issue_id')
            ->where('shop_floor_issues.status', 'cancelled')
            ->whereBetween('shop_floor_issues.cancelled_at', [$from, $to])
            ->selectRaw('COALESCE(SUM(shop_floor_issue_items.total_cost), 0) AS rev_cost')
            ->first();

        // Net inventory shrinkage/loss from count corrections & damaged write-offs.
        // Repairing damaged returns back into healthy stock recovers previously expensed cost (zero double counting).
        $adjustmentsAgg = StockAdjustment::query()
            ->whereIn('adjustment_type', ['count_correction', 'damaged_writeoff', 'repair_to_normal'])
            ->whereBetween('adjustment_date', [$from, $to])
            ->where(static function ($sub): void {
                $sub->where('status', 'posted')
                    ->orWhere(static function ($c): void {
                        $c->where('status', 'cancelled')->whereNotNull('cancelled_at');
                    });
            })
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
        $adjustmentsCancelAgg = StockAdjustment::query()
            ->where('status', 'cancelled')
            ->whereIn('adjustment_type', ['count_correction', 'damaged_writeoff', 'repair_to_normal'])
            ->whereBetween('cancelled_at', [$from, $to])
            ->selectRaw("
                COALESCE(SUM(CASE
                    WHEN adjustment_type = 'damaged_writeoff' THEN total_cost
                    WHEN adjustment_type = 'repair_to_normal' THEN -total_cost
                    WHEN adjustment_type = 'count_correction' AND diff_qty < 0 THEN total_cost
                    WHEN adjustment_type = 'count_correction' AND diff_qty > 0 THEN -total_cost
                    ELSE 0
                END), 0) AS rev_shrinkage
            ")
            ->first();

        $purchasesAgg = PurchaseInvoice::query()
            ->where($periodActive)
            ->selectRaw('COALESCE(SUM(total_amount), 0) AS gross_purchases')
            ->first();
        $purchasesCancelAgg = PurchaseInvoice::query()
            ->where('status', 'cancelled')
            ->whereBetween('cancelled_at', [$from, $to])
            ->selectRaw('COALESCE(SUM(total_amount), 0) AS rev_purchases')
            ->first();

        $expensesAgg = Expense::query()
            ->whereBetween('expense_date', [$from, $to])
            ->where(static function ($sub): void {
                $sub->where('status', 'posted')
                    ->orWhere(static function ($c): void {
                        $c->where('status', 'cancelled')->whereNotNull('cancelled_at');
                    });
            })
            ->selectRaw('COALESCE(SUM(amount), 0) AS total_expenses')
            ->first();
        $expensesCancelAgg = Expense::query()
            ->where('status', 'cancelled')
            ->whereBetween('cancelled_at', [$from, $to])
            ->selectRaw('COALESCE(SUM(amount), 0) AS rev_expenses')
            ->first();

        $balancesAgg = Party::query()
            ->selectRaw("
                COALESCE(SUM(CASE WHEN type = 'trader' AND current_balance > 0 THEN current_balance ELSE 0 END), 0) AS receivables,
                COALESCE(SUM(CASE WHEN type = 'supplier' AND current_balance > 0 THEN current_balance ELSE 0 END), 0) AS payables,
                COALESCE(SUM(CASE WHEN type = 'trader' AND current_balance < 0 THEN -current_balance ELSE 0 END), 0) AS trader_advances,
                COALESCE(SUM(CASE WHEN type = 'supplier' AND current_balance < 0 THEN -current_balance ELSE 0 END), 0) AS supplier_advances
            ")
            ->first();

        $grossSales = DecimalMath::subMoney(
            DecimalMath::money((string) ($salesAgg?->gross_sales ?? '0')),
            DecimalMath::money((string) ($salesCancelAgg?->rev_sales ?? '0')),
        );
        $salesCogs = DecimalMath::subMoney(
            DecimalMath::money((string) ($salesAgg?->total_cogs ?? '0')),
            DecimalMath::money((string) ($salesCancelAgg?->rev_cogs ?? '0')),
        );
        $goodReturnCogs = DecimalMath::subMoney(
            DecimalMath::money((string) ($goodReturnCogsAgg?->good_return_cogs ?? '0')),
            DecimalMath::money((string) ($goodReturnCogsCancelAgg?->rev_good_return_cogs ?? '0')),
        );
        $salesReturns = DecimalMath::subMoney(
            DecimalMath::money((string) ($returnsAgg?->sales_returns ?? '0')),
            DecimalMath::money((string) ($returnsCancelAgg?->rev_sales_returns ?? '0')),
        );
        $salesDiscounts = DecimalMath::subMoney(
            DecimalMath::money((string) ($discountsAgg?->sales_discounts ?? '0')),
            DecimalMath::money((string) ($discountsCancelAgg?->rev_sales_discounts ?? '0')),
        );
        $purchaseDiscounts = DecimalMath::subMoney(
            DecimalMath::money((string) ($discountsAgg?->purchase_discounts ?? '0')),
            DecimalMath::money((string) ($discountsCancelAgg?->rev_purchase_discounts ?? '0')),
        );
        $grossPurchases = DecimalMath::subMoney(
            DecimalMath::money((string) ($purchasesAgg?->gross_purchases ?? '0')),
            DecimalMath::money((string) ($purchasesCancelAgg?->rev_purchases ?? '0')),
        );
        $purchaseReturns = DecimalMath::subMoney(
            DecimalMath::money((string) ($returnsAgg?->purchase_returns ?? '0')),
            DecimalMath::money((string) ($returnsCancelAgg?->rev_purchase_returns ?? '0')),
        );
        $expenses = DecimalMath::subMoney(
            DecimalMath::money((string) ($expensesAgg?->total_expenses ?? '0')),
            DecimalMath::money((string) ($expensesCancelAgg?->rev_expenses ?? '0')),
        );
        $shopFloorCost = DecimalMath::subMoney(
            DecimalMath::money((string) ($shopFloorAgg?->total_cost ?? '0')),
            DecimalMath::money((string) ($shopFloorCancelAgg?->rev_cost ?? '0')),
        );
        $shrinkageCost = DecimalMath::subMoney(
            DecimalMath::money((string) ($adjustmentsAgg?->net_shrinkage ?? '0')),
            DecimalMath::money((string) ($adjustmentsCancelAgg?->rev_shrinkage ?? '0')),
        );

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
