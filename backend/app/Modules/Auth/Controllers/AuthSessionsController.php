<?php

declare(strict_types=1);

namespace App\Modules\Auth\Controllers;

use App\Support\Audit\AuditLogger;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;

final class AuthSessionsController
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $currentId = $user?->currentAccessToken()?->id;

        $sessions = $user->tokens()
            ->orderByDesc('last_used_at')
            ->orderByDesc('id')
            ->get(['id', 'name', 'last_used_at', 'expires_at', 'created_at'])
            ->map(static fn (PersonalAccessToken $token): array => [
                'id' => $token->id,
                'name' => $token->name,
                'is_current' => $currentId !== null && $token->id === $currentId,
                'last_used_at' => $token->last_used_at?->toIso8601String(),
                'expires_at' => $token->expires_at?->toIso8601String(),
                'created_at' => $token->created_at?->toIso8601String(),
            ])
            ->values()
            ->all();

        return ApiResponse::success($sessions);
    }

    public function destroy(Request $request, int $sessionId): JsonResponse
    {
        $user = $request->user();
        $token = $user->tokens()->where('id', $sessionId)->first();
        if ($token === null) {
            return ApiResponse::error('الجلسة المطلوبة غير موجودة', 404);
        }

        $token->delete();

        AuditLogger::log(
            action: 'auth.session_revoked',
            entityType: 'user',
            entityId: (int) $user->id,
            userId: (int) $user->id,
            after: ['revoked_token_id' => $sessionId],
        );

        return ApiResponse::success(null, 'تم إنهاء الجلسة بنجاح');
    }
}
