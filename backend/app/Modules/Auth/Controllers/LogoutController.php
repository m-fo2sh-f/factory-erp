<?php

declare(strict_types=1);

namespace App\Modules\Auth\Controllers;

use App\Modules\Auth\Actions\LogoutUserAction;
use App\Modules\Auth\Models\User;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class LogoutController
{
    public function __construct(
        private readonly LogoutUserAction $action,
    ) {}

    public function __invoke(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $this->action->execute($user);

        return ApiResponse::success(null, 'تم تسجيل الخروج بنجاح');
    }
}
