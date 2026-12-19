<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Controllers;

use App\Modules\Catalog\Actions\CreateItemAction;
use App\Modules\Catalog\Requests\StoreItemRequest;
use App\Modules\Catalog\Resources\ItemResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class StoreItemController
{
    public function __construct(
        private readonly CreateItemAction $action,
    ) {}

    public function __invoke(StoreItemRequest $request): JsonResponse
    {
        $item = $this->action->execute($request->validated());

        return ApiResponse::created(
            ItemResource::make($item),
            'تم إضافة الصنف بنجاح',
        );
    }
}
