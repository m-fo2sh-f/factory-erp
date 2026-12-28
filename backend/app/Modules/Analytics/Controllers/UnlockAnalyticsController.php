<?php

declare(strict_types=1);

namespace App\Modules\Analytics\Controllers;

use App\Modules\Auth\Models\User;
use App\Modules\Factory\Contracts\FactoryContextInterface;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class UnlockAnalyticsController
{
    public const int TTL_HOURS = 8;

    public static function cacheKey(string $factoryKey, int $userId, int $accessTokenId, string $plainToken): string
    {
        return "analytics_unlock:{$factoryKey}:{$userId}:{$accessTokenId}:".hash('sha256', $plainToken);
    }

    public static function passwordFingerprint(User $user): string
    {
        return substr(hash('sha256', (string) $user->password), 0, 16);
    }

    public function __invoke(Request $request, FactoryContextInterface $factoryContext): JsonResponse
    {
        $validated = $request->validate([
            'password' => ['required', 'string', 'max:200'],
        ], [
            'password.required' => 'يرجى إدخال كلمة مرور حسابك لإظهار الإحصائيات',
            'password.string' => 'صيغة كلمة المرور غير صحيحة',
        ]);

        /** @var User $user */
        $user = $request->user();
        if (! Hash::check((string) $validated['password'], (string) $user->password)) {
            throw ValidationException::withMessages([
                'password' => ['كلمة المرور غير صحيحة — ستبقى الإحصائيات مخفية'],
            ]);
        }

        $factoryKey = $factoryContext->key();
        $accessToken = $user->currentAccessToken();
        $accessTokenId = ($accessToken !== null && isset($accessToken->id)) ? (int) $accessToken->id : 0;
        $unlockToken = Str::random(48);
        $expiresAt = now()->addHours(self::TTL_HOURS);

        Cache::put(
            self::cacheKey($factoryKey, (int) $user->id, $accessTokenId, $unlockToken),
            [
                'factory_key' => $factoryKey,
                'user_id' => (int) $user->id,
                'token_id' => $accessTokenId,
                'pw_fp' => self::passwordFingerprint($user),
            ],
            $expiresAt,
        );

        return ApiResponse::success([
            'unlocked' => true,
            'unlock_token' => $unlockToken,
            'expires_at' => $expiresAt->toIso8601String(),
        ], 'تم فتح الإحصائيات لهذه الجلسة');
    }
}
