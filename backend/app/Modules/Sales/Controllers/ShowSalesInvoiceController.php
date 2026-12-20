<?php

declare(strict_types=1);

namespace App\Modules\Sales\Controllers;

use App\Modules\Sales\Models\SalesInvoice;
use App\Modules\Sales\Resources\SalesInvoiceResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class ShowSalesInvoiceController
{
    public function __invoke(SalesInvoice $salesInvoice): JsonResponse
    {
        $salesInvoice->load(['trader:id,name,phone,address,current_balance', 'items.item:id,code,name,unit']);

        return ApiResponse::success(SalesInvoiceResource::make($salesInvoice));
    }
}
