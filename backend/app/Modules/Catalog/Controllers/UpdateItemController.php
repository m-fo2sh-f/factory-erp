<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Controllers;

use App\Modules\Catalog\Actions\UpdateItemAction;
use App\Modules\Catalog\Models\Item;
use App\Modules\Catalog\Requests\UpdateItemRequest;
use App\Modules\Catalog\Resources\ItemResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class UpdateItemController
{
    public function __construct(
        private readonly UpdateItemAction $action,
    ) {}

    public function __invoke(UpdateItemRequest $request, Item $item): JsonResponse
    {
        $updated = $this->action->execute($item, $request->validated());

        return ApiResponse::success(
            ItemResource::make($updated),
            'تم تحديث بيانات الصنف بنجاح',
        );
    }
}
