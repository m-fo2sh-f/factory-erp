<?php

declare(strict_types=1);

namespace App\Modules\Sales\Controllers;

use App\Modules\Sales\Actions\CreateSalesInvoiceAction;
use App\Modules\Sales\Requests\StoreSalesInvoiceRequest;
use App\Modules\Sales\Resources\SalesInvoiceResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class StoreSalesInvoiceController
{
    public function __invoke(StoreSalesInvoiceRequest $request, CreateSalesInvoiceAction $action): JsonResponse
    {
        $invoice = $action->execute($request->validated(), (int) $request->user()?->id);

        return ApiResponse::created(
            SalesInvoiceResource::make($invoice),
            'تم حفظ فاتورة البيع وخصم البضاعة من المخزن بنجاح',
        );
    }
}
