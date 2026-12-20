<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Controllers;

use App\Modules\Catalog\Actions\ShowItemDetailsAction;
use App\Modules\Catalog\Models\Item;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class ShowItemController
{
    public function __invoke(Item $item, ShowItemDetailsAction $action): JsonResponse
    {
        return ApiResponse::success($action->execute($item));
    }
}
