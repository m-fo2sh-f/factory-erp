<?php

declare(strict_types=1);

namespace App\Modules\Parties\Controllers;

use App\Modules\Parties\Actions\ListPartiesAction;
use App\Modules\Parties\Requests\ListPartiesRequest;
use App\Modules\Parties\Resources\PartyResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class ListPartiesController
{
    public function __construct(
        private readonly ListPartiesAction $action,
    ) {}

    public function __invoke(ListPartiesRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $result = $this->action->execute([
            'type' => $validated['type'] ?? null,
            'supplier_category' => $validated['supplier_category'] ?? null,
            'search' => $validated['search'] ?? null,
            'active_only' => $request->boolean('active_only'),
            'per_page' => isset($validated['per_page']) ? (int) $validated['per_page'] : 25,
        ]);

        $paginator = $result['paginator'];

        return ApiResponse::paginated(
            $paginator,
            PartyResource::collection($paginator->items()),
            ['summary' => $result['summary']],
        );
    }
}
