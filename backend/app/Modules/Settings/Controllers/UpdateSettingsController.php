<?php

declare(strict_types=1);

namespace App\Modules\Settings\Controllers;

use App\Modules\Settings\Actions\UpdateFactorySettingsAction;
use App\Modules\Settings\Requests\UpdateFactorySettingsRequest;
use App\Modules\Settings\Resources\FactorySettingResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class UpdateSettingsController
{
    public function __construct(
        private readonly UpdateFactorySettingsAction $action,
    ) {}

    public function __invoke(UpdateFactorySettingsRequest $request): JsonResponse
    {
        $setting = $this->action->execute($request->validated());

        return ApiResponse::success(
            FactorySettingResource::make($setting),
            'تم حفظ إعدادات المصنع بنجاح',
        );
    }
}
