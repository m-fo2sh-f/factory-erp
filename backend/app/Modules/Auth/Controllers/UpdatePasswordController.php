<?php

declare(strict_types=1);

namespace App\Modules\Auth\Controllers;

use App\Modules\Auth\Actions\UpdatePasswordAction;
use App\Modules\Auth\Models\User;
use App\Modules\Auth\Requests\UpdatePasswordRequest;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class UpdatePasswordController
{
    public function __construct(
        private readonly UpdatePasswordAction $action,
    ) {}

    public function __invoke(UpdatePasswordRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $this->action->execute(
            $user,
            (string) $request->validated('current_password'),
            (string) $request->validated('password'),
        );

        return ApiResponse::success(null, 'تم تغيير كلمة المرور بنجاح');
    }
}
