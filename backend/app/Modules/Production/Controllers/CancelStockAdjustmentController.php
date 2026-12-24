<?php

declare(strict_types=1);

namespace App\Modules\Production\Controllers;

use App\Modules\Production\Actions\CancelStockAdjustmentAction;
use App\Modules\Production\Models\StockAdjustment;
use App\Modules\Production\Resources\StockAdjustmentResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CancelStockAdjustmentController
{
    public function __invoke(
        Request $request,
        StockAdjustment $stockAdjustment,
        CancelStockAdjustmentAction $action,
    ): JsonResponse {
        $cancelled = $action->execute((int) $stockAdjustment->id, (int) $request->user()?->id);

        return ApiResponse::success(
            StockAdjustmentResource::make($cancelled),
            'تم إلغاء حركة تسوية المخزن وعكس أثرها بنجاح',
        );
    }
}
