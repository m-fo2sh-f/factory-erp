<?php

declare(strict_types=1);

namespace App\Modules\Auth\Controllers;

use App\Modules\Auth\Actions\LoginUserAction;
use App\Modules\Auth\Requests\LoginRequest;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class LoginController
{
    public function __construct(
        private readonly LoginUserAction $action,
    ) {}

    public function __invoke(LoginRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $session = $this->action->execute(
            (string) $validated['username'],
            (string) $validated['password'],
            isset($validated['device_name']) ? (string) $validated['device_name'] : null,
        );

        return ApiResponse::success($session, 'تم تسجيل الدخول بنجاح');
    }
}
