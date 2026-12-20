<?php

declare(strict_types=1);

namespace App\Modules\Production\Controllers;

use App\Modules\Production\Models\ProductionBatch;
use App\Modules\Production\Resources\ProductionBatchResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListProductionBatchesController
{
    public function __invoke(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->query('per_page', 25), 1), 100);
        $status = $request->query('status');

        $query = ProductionBatch::query()
            ->with(['finishedItem:id,code,name,unit', 'materials.item:id,code,name,unit,type'])
            ->orderByDesc('batch_date')
            ->orderByDesc('id');

        if (is_string($status) && in_array($status, ['posted', 'cancelled'], true)) {
            $query->where('status', $status);
        }

        $paginator = $query->paginate($perPage);

        return ApiResponse::paginated(
            $paginator,
            ProductionBatchResource::collection($paginator->items()),
        );
    }
}
