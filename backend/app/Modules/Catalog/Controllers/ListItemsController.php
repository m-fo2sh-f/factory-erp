<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Controllers;

use App\Modules\Catalog\Actions\ListItemsAction;
use App\Modules\Catalog\Requests\ListItemsRequest;
use App\Modules\Catalog\Resources\ItemResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class ListItemsController
{
    public function __construct(
        private readonly ListItemsAction $action,
    ) {}

    public function __invoke(ListItemsRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $result = $this->action->execute([
            'type' => $validated['type'] ?? null,
            'exclude_type' => $validated['exclude_type'] ?? null,
            'search' => $validated['search'] ?? null,
            'low_stock' => $request->boolean('low_stock'),
            'active_only' => $request->boolean('active_only'),
            'per_page' => isset($validated['per_page']) ? (int) $validated['per_page'] : 25,
        ]);

        $paginator = $result['paginator'];

        return ApiResponse::paginated(
            $paginator,
            ItemResource::collection($paginator->items()),
            ['summary' => $result['summary']],
        );
    }
}
