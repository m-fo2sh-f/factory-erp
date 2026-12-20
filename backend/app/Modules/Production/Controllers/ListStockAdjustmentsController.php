<?php

declare(strict_types=1);

namespace App\Modules\Production\Controllers;

use App\Modules\Production\Models\StockAdjustment;
use App\Modules\Production\Resources\StockAdjustmentResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListStockAdjustmentsController
{
    public function __invoke(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->query('per_page', 25), 1), 100);
        $type = $request->query('adjustment_type');

        $query = StockAdjustment::query()
            ->with(['item:id,code,name,unit,type', 'supplier:id,name'])
            ->orderByDesc('adjustment_date')
            ->orderByDesc('id');

        if (is_string($type) && in_array($type, ['count_correction', 'opening_stock', 'repair_to_normal', 'damaged_writeoff'], true)) {
            $query->where('adjustment_type', $type);
        }

        $paginator = $query->paginate($perPage);

        return ApiResponse::paginated(
            $paginator,
            StockAdjustmentResource::collection($paginator->items()),
        );
    }
}
