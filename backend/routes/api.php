<?php

use App\Modules\Analytics\Controllers\AnalyticsOverviewController;
use App\Modules\Analytics\Controllers\AnalyticsSummaryController;
use App\Modules\Analytics\Controllers\UnlockAnalyticsController;
use App\Modules\Attachments\Controllers\AttachmentsController;
use App\Modules\Auth\Controllers\AuthSessionsController;
use App\Modules\Auth\Controllers\AuthUsersController;
use App\Modules\Auth\Controllers\LoginController;
use App\Modules\Auth\Controllers\LogoutController;
use App\Modules\Auth\Controllers\MeController;
use App\Modules\Auth\Controllers\UpdatePasswordController;
use App\Modules\Catalog\Controllers\ListItemsController;
use App\Modules\Catalog\Controllers\ShowItemController;
use App\Modules\Catalog\Controllers\StoreItemController;
use App\Modules\Catalog\Controllers\SyncItemPackagingController;
use App\Modules\Catalog\Controllers\UpdateItemController;
use App\Modules\Expenses\Controllers\ExpensesController;
use App\Modules\Factory\Controllers\FactoryListController;
use App\Modules\Inventory\Controllers\ListItemMovementsController;
use App\Modules\Parties\Controllers\LastPartyPriceController;
use App\Modules\Parties\Controllers\ListPartiesController;
use App\Modules\Parties\Controllers\PartyLedgerStatementController;
use App\Modules\Parties\Controllers\ShowPartyController;
use App\Modules\Parties\Controllers\StorePartyController;
use App\Modules\Parties\Controllers\UpdatePartyController;
use App\Modules\Payments\Controllers\BouncePaymentController;
use App\Modules\Payments\Controllers\CancelPaymentController;
use App\Modules\Payments\Controllers\ClearPaymentController;
use App\Modules\Payments\Controllers\ListPaymentsController;
use App\Modules\Payments\Controllers\StorePaymentController;
use App\Modules\Production\Controllers\CancelProductionBatchController;
use App\Modules\Production\Controllers\CancelShopFloorIssueController;
use App\Modules\Production\Controllers\CancelStockAdjustmentController;
use App\Modules\Production\Controllers\ListProductionBatchesController;
use App\Modules\Production\Controllers\ListShopFloorIssuesController;
use App\Modules\Production\Controllers\ListStockAdjustmentsController;
use App\Modules\Production\Controllers\StoreProductionBatchController;
use App\Modules\Production\Controllers\StoreShopFloorIssueController;
use App\Modules\Production\Controllers\StoreStockAdjustmentController;
use App\Modules\Purchases\Controllers\CancelPurchaseInvoiceController;
use App\Modules\Purchases\Controllers\ListPurchaseInvoicesController;
use App\Modules\Purchases\Controllers\ShowPurchaseInvoiceController;
use App\Modules\Purchases\Controllers\StorePurchaseInvoiceController;
use App\Modules\Returns\Controllers\ReturnsController;
use App\Modules\Sales\Controllers\CancelSalesInvoiceController;
use App\Modules\Sales\Controllers\ListSalesInvoicesController;
use App\Modules\Sales\Controllers\ShowSalesInvoiceController;
use App\Modules\Sales\Controllers\StoreSalesInvoiceController;
use App\Modules\Settings\Controllers\AuditLogsController;
use App\Modules\Settings\Controllers\ShowSettingsController;
use App\Modules\Settings\Controllers\UpdateSettingsController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::get('/factories', FactoryListController::class);

    Route::middleware('factory.db')->group(function (): void {
        Route::post('/auth/login', LoginController::class)
            ->middleware('throttle:10,1');

        Route::middleware(['auth:sanctum', 'role:owner,operator'])->group(function (): void {
            Route::post('/auth/logout', LogoutController::class);
            Route::get('/auth/me', MeController::class);
            Route::get('/auth/sessions', [AuthSessionsController::class, 'index'])
                ->middleware('role:owner');
            Route::delete('/auth/sessions/{sessionId}', [AuthSessionsController::class, 'destroy'])
                ->middleware('role:owner');
            Route::get('/auth/users', [AuthUsersController::class, 'index'])
                ->middleware('role:owner');
            Route::post('/auth/users', [AuthUsersController::class, 'store'])
                ->middleware('role:owner');
            Route::put('/auth/users/{user}', [AuthUsersController::class, 'update'])
                ->middleware('role:owner');
            Route::get('/audit-logs', [AuditLogsController::class, 'index'])
                ->middleware('role:owner');

            Route::get('/settings', ShowSettingsController::class);
            Route::put('/settings', UpdateSettingsController::class)
                ->middleware('role:owner');
            Route::put('/settings/password', UpdatePasswordController::class)
                ->middleware(['role:owner', 'throttle:10,1']);

            Route::get('/items', ListItemsController::class);
            Route::post('/items', StoreItemController::class)->middleware(['role:owner', 'idempotent:optional']);
            Route::get('/items/{item}', ShowItemController::class);
            Route::put('/items/{item}', UpdateItemController::class)->middleware(['role:owner', 'idempotent:optional']);
            Route::get('/items/{item}/movements', ListItemMovementsController::class);
            Route::put('/items/{item}/packaging', SyncItemPackagingController::class)->middleware('role:owner');

            Route::get('/parties', ListPartiesController::class);
            Route::post('/parties', StorePartyController::class)->middleware('idempotent:optional');
            Route::get('/parties/{party}', ShowPartyController::class);
            Route::put('/parties/{party}', UpdatePartyController::class)->middleware('idempotent:optional');
            Route::get('/parties/{party}/last-price', LastPartyPriceController::class);
            Route::get('/parties/{party}/ledger', PartyLedgerStatementController::class);

            Route::get('/payments', ListPaymentsController::class);
            Route::post('/payments', StorePaymentController::class)->middleware('idempotent:required');
            Route::post('/payments/{payment}/clear', ClearPaymentController::class)->middleware(['role:owner', 'idempotent:required']);
            Route::post('/payments/{payment}/bounce', BouncePaymentController::class)->middleware(['role:owner', 'idempotent:required']);
            Route::post('/payments/{payment}/cancel', CancelPaymentController::class)->middleware(['role:owner', 'idempotent:required']);

            Route::get('/returns/returnable-invoices', [ReturnsController::class, 'returnableInvoices']);
            Route::get('/returns/supplier-lots', [ReturnsController::class, 'supplierLots']);
            Route::get('/returns', [ReturnsController::class, 'index']);
            Route::post('/returns', [ReturnsController::class, 'store'])->middleware('idempotent:required');
            Route::post('/returns/{return}/cancel', [ReturnsController::class, 'cancel'])->middleware(['role:owner', 'idempotent:required']);

            Route::get('/expenses', [ExpensesController::class, 'index']);
            Route::post('/expenses', [ExpensesController::class, 'store'])->middleware('idempotent:required');
            Route::post('/expenses/{expense}/cancel', [ExpensesController::class, 'cancel'])->middleware(['role:owner', 'idempotent:required']);

            Route::get('/analytics/overview', AnalyticsOverviewController::class);
            Route::post('/analytics/unlock', UnlockAnalyticsController::class)
                ->middleware('throttle:10,1');
            Route::get('/analytics/summary', AnalyticsSummaryController::class);

            Route::get('/attachments', [AttachmentsController::class, 'index']);
            Route::post('/attachments', [AttachmentsController::class, 'store'])->middleware('idempotent:required');
            Route::get('/attachments/{attachment}/file', [AttachmentsController::class, 'file']);
            Route::delete('/attachments/{attachment}', [AttachmentsController::class, 'destroy'])->middleware('role:owner');

            Route::get('/purchase-invoices', ListPurchaseInvoicesController::class);
            Route::post('/purchase-invoices', StorePurchaseInvoiceController::class)->middleware('idempotent:required');
            Route::get('/purchase-invoices/{purchaseInvoice}', ShowPurchaseInvoiceController::class);
            Route::post('/purchase-invoices/{purchaseInvoice}/cancel', CancelPurchaseInvoiceController::class)->middleware(['role:owner', 'idempotent:required']);

            Route::get('/sales-invoices', ListSalesInvoicesController::class);
            Route::post('/sales-invoices', StoreSalesInvoiceController::class)->middleware('idempotent:required');
            Route::get('/sales-invoices/{salesInvoice}', ShowSalesInvoiceController::class);
            Route::post('/sales-invoices/{salesInvoice}/cancel', CancelSalesInvoiceController::class)->middleware(['role:owner', 'idempotent:required']);

            Route::get('/production-batches', ListProductionBatchesController::class);
            Route::post('/production-batches', StoreProductionBatchController::class)->middleware('idempotent:required');
            Route::post('/production-batches/{productionBatch}/cancel', CancelProductionBatchController::class)->middleware(['role:owner', 'idempotent:required']);

            Route::get('/shop-floor-issues', ListShopFloorIssuesController::class);
            Route::post('/shop-floor-issues', StoreShopFloorIssueController::class)->middleware('idempotent:required');
            Route::post('/shop-floor-issues/{shopFloorIssue}/cancel', CancelShopFloorIssueController::class)->middleware(['role:owner', 'idempotent:required']);

            Route::get('/stock-adjustments', ListStockAdjustmentsController::class);
            Route::post('/stock-adjustments', StoreStockAdjustmentController::class)->middleware(['role:owner', 'idempotent:required']);
            Route::post('/stock-adjustments/{stockAdjustment}/cancel', CancelStockAdjustmentController::class)->middleware(['role:owner', 'idempotent:required']);
        });
    });
});
