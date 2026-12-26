<?php

declare(strict_types=1);

namespace App\Modules\Auth\Actions;

use App\Modules\Auth\Models\User;
use App\Support\Audit\AuditLogger;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

final class LoginUserAction
{
    public function __construct(
        private readonly BuildAuthSessionAction $buildSession,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function execute(string $username, string $password, ?string $deviceName = null): array
    {
        $user = User::query()
            ->where('username', trim($username))
            ->first();

        if ($user === null || ! Hash::check($password, $user->password)) {
            throw ValidationException::withMessages([
                'username' => ['اسم المستخدم أو كلمة المرور غير صحيحة'],
            ]);
        }

        if (! $user->is_active) {
            throw ValidationException::withMessages([
                'username' => ['هذا الحساب موقوف حالياً'],
            ]);
        }

        $safeDeviceName = $deviceName !== null && trim($deviceName) !== '' ? trim($deviceName) : 'web-device';
        $token = $user->createToken($safeDeviceName)->plainTextToken;

        AuditLogger::log(
            action: 'auth.login',
            entityType: 'user',
            entityId: $user->id,
            userId: $user->id,
            after: ['username' => $user->username, 'device' => $safeDeviceName, 'role' => $user->role],
        );

        return $this->buildSession->execute($user, $token);
    }
}
