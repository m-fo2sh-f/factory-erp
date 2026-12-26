<?php

declare(strict_types=1);

namespace App\Support\Http;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RequireRoleMiddleware
{
    private const array VALID_ROLES = ['owner', 'operator'];

    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();
        if ($user === null) {
            return ApiResponse::error('انتهت جلسة الدخول، يرجى تسجيل الدخول مرة أخرى', 401);
        }

        // Fail-closed: missing or unrecognized role is NEVER elevated to owner
        $userRole = is_string($user->role ?? null) ? trim($user->role) : '';
        if ($userRole === '' || ! in_array($userRole, self::VALID_ROLES, true)) {
            return ApiResponse::error('صلاحية الحساب غير صالحة — تواصل مع صاحب المصنع', 403);
        }

        if ($roles !== [] && ! in_array($userRole, $roles, true)) {
            return ApiResponse::error('ليس لديك صلاحية لتنفيذ هذا الإجراء', 403);
        }

        return $next($request);
    }
}
