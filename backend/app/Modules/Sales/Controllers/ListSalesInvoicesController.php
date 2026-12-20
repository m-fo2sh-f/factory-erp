<?php

declare(strict_types=1);

namespace App\Modules\Sales\Controllers;

use App\Modules\Sales\Actions\ListSalesInvoicesAction;
use App\Modules\Sales\Requests\ListSalesInvoicesRequest;
use App\Modules\Sales\Resources\SalesInvoiceResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class ListSalesInvoicesController
{
    public function __invoke(ListSalesInvoicesRequest $request, ListSalesInvoicesAction $action): JsonResponse
    {
        $result = $action->execute($request->validated());

        return ApiResponse::paginated(
            $result['paginator'],
            SalesInvoiceResource::collection($result['paginator']->items()),
            ['summary' => $result['summary']],
        );
    }
}
