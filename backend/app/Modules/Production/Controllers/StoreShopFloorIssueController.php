<?php

declare(strict_types=1);

namespace App\Modules\Production\Controllers;

use App\Modules\Production\Actions\CreateShopFloorIssueAction;
use App\Modules\Production\Requests\StoreShopFloorIssueRequest;
use App\Modules\Production\Resources\ShopFloorIssueResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class StoreShopFloorIssueController
{
    public function __invoke(
        StoreShopFloorIssueRequest $request,
        CreateShopFloorIssueAction $action,
    ): JsonResponse {
        $issue = $action->execute($request->validated(), (int) $request->user()?->id);

        return ApiResponse::created(
            ShopFloorIssueResource::make($issue),
            'تم تسجيل إذن الصرف للصالة وخصم الكميات من المخزن بنجاح',
        );
    }
}
