<?php

declare(strict_types=1);

namespace App\Support\Http;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RequireRoleMiddleware
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();
        if ($user === null) {
            return ApiResponse::error('انتهت جلسة الدخول، يرجى تسجيل الدخول مرة أخرى', 401);
        }

        $userRole = (string) ($user->role ?? 'owner');
        if ($roles !== [] && ! in_array($userRole, $roles, true)) {
            return ApiResponse::error('ليس لديك صلاحية لتنفيذ هذا الإجراء', 403);
        }

        return $next($request);
    }
}
