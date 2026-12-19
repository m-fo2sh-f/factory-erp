<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Controllers;

use App\Modules\Catalog\Actions\ListItemsAction;
use App\Modules\Catalog\Resources\ItemResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListItemsController
{
    public function __construct(
        private readonly ListItemsAction $action,
    ) {}

    public function __invoke(Request $request): JsonResponse
    {
        $result = $this->action->execute([
            'type' => $request->query('type'),
            'search' => $request->query('search'),
            'low_stock' => $request->boolean('low_stock'),
            'active_only' => $request->boolean('active_only'),
            'per_page' => (int) $request->query('per_page', '25'),
        ]);

        $paginator = $result['paginator'];

        return response()->json([
            'success' => true,
            'data' => ItemResource::collection($paginator->items()),
            'summary' => $result['summary'],
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]);
    }
}
