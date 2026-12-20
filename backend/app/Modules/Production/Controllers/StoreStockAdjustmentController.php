<?php

declare(strict_types=1);

namespace App\Modules\Production\Controllers;

use App\Modules\Production\Actions\CreateStockAdjustmentAction;
use App\Modules\Production\Requests\StoreStockAdjustmentRequest;
use App\Modules\Production\Resources\StockAdjustmentResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class StoreStockAdjustmentController
{
    public function __invoke(
        StoreStockAdjustmentRequest $request,
        CreateStockAdjustmentAction $action,
    ): JsonResponse {
        $adjustment = $action->execute($request->validated(), (int) $request->user()?->id);

        return ApiResponse::created(
            StockAdjustmentResource::make($adjustment),
            'تم تسجيل حركة تسوية المخزن بنجاح',
        );
    }
}
