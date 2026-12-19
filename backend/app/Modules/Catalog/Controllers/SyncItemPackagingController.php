<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Controllers;

use App\Modules\Catalog\Actions\SyncItemPackagingAction;
use App\Modules\Catalog\Models\Item;
use App\Modules\Catalog\Requests\SyncItemPackagingRequest;
use App\Modules\Catalog\Resources\ItemResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class SyncItemPackagingController
{
    public function __construct(
        private readonly SyncItemPackagingAction $action,
    ) {}

    public function __invoke(SyncItemPackagingRequest $request, Item $item): JsonResponse
    {
        /** @var array<int, array{supply_item_id: int, qty_per_piece: string|int}> $entries */
        $entries = $request->validated('items');
        $updated = $this->action->execute($item, $entries);

        return ApiResponse::success(
            ItemResource::make($updated),
            'تم حفظ مستلزمات التغليف الافتراضية بنجاح',
        );
    }
}
