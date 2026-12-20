<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Controllers;

use App\Modules\Purchases\Actions\CreatePurchaseInvoiceAction;
use App\Modules\Purchases\Requests\StorePurchaseInvoiceRequest;
use App\Modules\Purchases\Resources\PurchaseInvoiceResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class StorePurchaseInvoiceController
{
    public function __invoke(
        StorePurchaseInvoiceRequest $request,
        CreatePurchaseInvoiceAction $action,
    ): JsonResponse {
        $user = $request->user();
        $invoice = $action->execute($request->validated(), (int) $user?->id);

        return ApiResponse::created(
            PurchaseInvoiceResource::make($invoice),
            'تم حفظ فاتورة الشراء وإضافة البضاعة للمخزن بنجاح',
        );
    }
}
