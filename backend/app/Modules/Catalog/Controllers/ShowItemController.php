<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Controllers;

use App\Modules\Catalog\Models\Item;
use App\Modules\Catalog\Resources\ItemResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class ShowItemController
{
    public function __invoke(Item $item): JsonResponse
    {
        $item->load('packagingDefaults.supplyItem');

        return ApiResponse::success(ItemResource::make($item));
    }
}
