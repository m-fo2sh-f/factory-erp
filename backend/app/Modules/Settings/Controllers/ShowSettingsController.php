<?php

declare(strict_types=1);

namespace App\Modules\Settings\Controllers;

use App\Modules\Settings\Contracts\FactorySettingsProviderInterface;
use App\Modules\Settings\Resources\FactorySettingResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class ShowSettingsController
{
    public function __construct(
        private readonly FactorySettingsProviderInterface $settingsProvider,
    ) {}

    public function __invoke(): JsonResponse
    {
        return ApiResponse::success(
            FactorySettingResource::make($this->settingsProvider->getOrCreateCurrent()),
        );
    }
}
