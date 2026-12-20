<?php

declare(strict_types=1);

namespace App\Modules\Production\Controllers;

use App\Modules\Production\Actions\CancelShopFloorIssueAction;
use App\Modules\Production\Models\ShopFloorIssue;
use App\Modules\Production\Resources\ShopFloorIssueResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CancelShopFloorIssueController
{
    public function __invoke(
        Request $request,
        ShopFloorIssue $shopFloorIssue,
        CancelShopFloorIssueAction $action,
    ): JsonResponse {
        $cancelled = $action->execute($shopFloorIssue->id, (int) $request->user()?->id);

        return ApiResponse::success(
            ShopFloorIssueResource::make($cancelled),
            'تم إلغاء إذن الصرف واسترجاع المستلزمات للمخزن بنجاح',
        );
    }
}
