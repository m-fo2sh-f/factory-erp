<?php

declare(strict_types=1);

namespace App\Modules\Factory\Controllers;

use App\Modules\Factory\Services\FactoryDirectoryService;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class FactoryListController
{
    public function __construct(
        private readonly FactoryDirectoryService $directory,
    ) {}

    public function __invoke(): JsonResponse
    {
        return ApiResponse::success($this->directory->list());
    }
}
