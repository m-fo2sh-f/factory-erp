<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Controllers;

use App\Modules\Purchases\Actions\ShowPurchaseInvoiceAction;
use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Purchases\Resources\PurchaseInvoiceResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class ShowPurchaseInvoiceController
{
    public function __invoke(
        PurchaseInvoice $purchaseInvoice,
        ShowPurchaseInvoiceAction $action,
    ): JsonResponse {
        return ApiResponse::success(
            PurchaseInvoiceResource::make($action->execute($purchaseInvoice)),
        );
    }
}
