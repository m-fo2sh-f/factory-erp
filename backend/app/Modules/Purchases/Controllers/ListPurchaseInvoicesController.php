<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Controllers;

use App\Modules\Purchases\Actions\ListPurchaseInvoicesAction;
use App\Modules\Purchases\Requests\ListPurchaseInvoicesRequest;
use App\Modules\Purchases\Resources\PurchaseInvoiceResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class ListPurchaseInvoicesController
{
    public function __invoke(
        ListPurchaseInvoicesRequest $request,
        ListPurchaseInvoicesAction $action,
    ): JsonResponse {
        $result = $action->execute($request->validated());

        return ApiResponse::paginated(
            $result['paginator'],
            PurchaseInvoiceResource::collection($result['paginator']->items()),
            ['summary' => $result['summary']],
        );
    }
}
