<?php

declare(strict_types=1);

namespace App\Modules\Sales\Controllers;

use App\Modules\Sales\Actions\CancelSalesInvoiceAction;
use App\Modules\Sales\Models\SalesInvoice;
use App\Modules\Sales\Resources\SalesInvoiceResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CancelSalesInvoiceController
{
    public function __invoke(
        Request $request,
        SalesInvoice $salesInvoice,
        CancelSalesInvoiceAction $action,
    ): JsonResponse {
        $cancelled = $action->execute($salesInvoice->id, (int) $request->user()?->id);

        return ApiResponse::success(
            SalesInvoiceResource::make($cancelled),
            'تم إلغاء فاتورة البيع وإرجاع البضاعة للمخزن وعكس حساب التاجر',
        );
    }
}
