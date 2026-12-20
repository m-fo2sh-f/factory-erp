<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Controllers;

use App\Modules\Purchases\Actions\CancelPurchaseInvoiceAction;
use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Purchases\Resources\PurchaseInvoiceResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CancelPurchaseInvoiceController
{
    public function __invoke(
        Request $request,
        PurchaseInvoice $purchaseInvoice,
        CancelPurchaseInvoiceAction $action,
    ): JsonResponse {
        $cancelled = $action->execute($purchaseInvoice->id, (int) $request->user()?->id);

        return ApiResponse::success(
            PurchaseInvoiceResource::make($cancelled),
            'تم إلغاء فاتورة الشراء وعكس أثرها على المخزن وحساب المورد',
        );
    }
}
