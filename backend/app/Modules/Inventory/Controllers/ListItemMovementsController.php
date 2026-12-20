<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Controllers;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Models\StockMovement;
use App\Modules\Inventory\Resources\StockMovementResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListItemMovementsController
{
    public function __invoke(Request $request, Item $item): JsonResponse
    {
        $perPage = min(max((int) $request->query('per_page', 30), 1), 100);
        $bucket = $request->query('stock_bucket');

        $query = StockMovement::query()
            ->where('item_id', $item->id)
            ->orderByDesc('id');

        if (is_string($bucket) && in_array($bucket, ['normal', 'damaged'], true)) {
            $query->where('stock_bucket', $bucket);
        }

        $paginator = $query->paginate($perPage);

        return ApiResponse::paginated(
            $paginator,
            StockMovementResource::collection($paginator->items()),
        );
    }
}
