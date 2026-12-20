<?php

declare(strict_types=1);

namespace App\Modules\Production\Controllers;

use App\Modules\Production\Models\ShopFloorIssue;
use App\Modules\Production\Resources\ShopFloorIssueResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListShopFloorIssuesController
{
    public function __invoke(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->query('per_page', 25), 1), 100);
        $status = $request->query('status');

        $query = ShopFloorIssue::query()
            ->with('items.item:id,code,name,unit,type')
            ->orderByDesc('issue_date')
            ->orderByDesc('id');

        if (is_string($status) && in_array($status, ['posted', 'cancelled'], true)) {
            $query->where('status', $status);
        }

        $paginator = $query->paginate($perPage);

        return ApiResponse::paginated(
            $paginator,
            ShopFloorIssueResource::collection($paginator->items()),
        );
    }
}
