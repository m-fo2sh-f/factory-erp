<?php

declare(strict_types=1);

namespace App\Modules\Production\Controllers;

use App\Modules\Production\Actions\CancelProductionBatchAction;
use App\Modules\Production\Models\ProductionBatch;
use App\Modules\Production\Resources\ProductionBatchResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CancelProductionBatchController
{
    public function __invoke(
        Request $request,
        ProductionBatch $productionBatch,
        CancelProductionBatchAction $action,
    ): JsonResponse {
        $cancelled = $action->execute($productionBatch->id, (int) $request->user()?->id);

        return ApiResponse::success(
            ProductionBatchResource::make($cancelled),
            'تم إلغاء إذن التقفيل واسترجاع الخامات للمخزن بنجاح',
        );
    }
}
