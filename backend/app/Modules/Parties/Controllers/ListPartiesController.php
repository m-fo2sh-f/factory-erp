<?php

declare(strict_types=1);

namespace App\Modules\Parties\Controllers;

use App\Modules\Parties\Actions\ListPartiesAction;
use App\Modules\Parties\Resources\PartyResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListPartiesController
{
    public function __construct(
        private readonly ListPartiesAction $action,
    ) {}

    public function __invoke(Request $request): JsonResponse
    {
        $result = $this->action->execute([
            'type' => $request->query('type'),
            'supplier_category' => $request->query('supplier_category'),
            'search' => $request->query('search'),
            'active_only' => $request->boolean('active_only'),
            'per_page' => (int) $request->query('per_page', '25'),
        ]);

        $paginator = $result['paginator'];

        return response()->json([
            'success' => true,
            'data' => PartyResource::collection($paginator->items()),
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
