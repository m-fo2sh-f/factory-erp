<?php

declare(strict_types=1);

namespace App\Modules\Production\Controllers;

use App\Modules\Production\Actions\CreateProductionBatchAction;
use App\Modules\Production\Requests\StoreProductionBatchRequest;
use App\Modules\Production\Resources\ProductionBatchResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class StoreProductionBatchController
{
    public function __invoke(
        StoreProductionBatchRequest $request,
        CreateProductionBatchAction $action,
    ): JsonResponse {
        $batch = $action->execute($request->validated(), (int) $request->user()?->id);

        return ApiResponse::created(
            ProductionBatchResource::make($batch),
            'تم تسجيل تقفيل الشيفت وإضافة المنتج التام للمخزن بنجاح',
        );
    }
}
