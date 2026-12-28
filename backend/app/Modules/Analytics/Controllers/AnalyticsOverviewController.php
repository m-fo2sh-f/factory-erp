<?php

declare(strict_types=1);

namespace App\Modules\Analytics\Controllers;

use App\Modules\Analytics\Services\DashboardOverviewService;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class AnalyticsOverviewController
{
    public function __invoke(DashboardOverviewService $overviewService): JsonResponse
    {
        return ApiResponse::success($overviewService->getOverview());
    }
}
