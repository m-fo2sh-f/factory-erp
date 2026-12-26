<?php

declare(strict_types=1);

namespace App\Modules\Auth\Actions;

use App\Modules\Auth\Models\User;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Factory\Contracts\FactorySeederContract;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

final class SeedFactoryOwnerAction implements FactorySeederContract
{
    public function __construct(
        private readonly FactoryRegistryInterface $registry,
    ) {}

    public function seed(string $factoryKey): void
    {
        $config = $this->registry->configFor($factoryKey);
        $username = (string) $config['default_username'];
        $existing = User::query()->where('username', $username)->exists();
        if ($existing) {
            return;
        }

        $envPass = $config['default_password'] ?? null;
        $password = is_string($envPass) && $envPass !== '' ? $envPass : null;

        if ($password === null) {
            if (app()->environment('testing')) {
                $password = '123456';
            } else {
                $envKey = strtoupper($factoryKey).'_ADMIN_PASSWORD';
                throw new RuntimeException(
                    "لا يمكن إنشاء حساب المالك للمصنع [{$factoryKey}] بدون تعيين {$envKey} بكلمة مرور قوية (10 أحرف على الأقل).",
                );
            }
        } elseif (! app()->environment('testing') && mb_strlen($password) < 10) {
            $envKey = strtoupper($factoryKey).'_ADMIN_PASSWORD';
            throw new RuntimeException(
                "كلمة المرور في {$envKey} ضعيفة — يجب أن تكون 10 أحرف على الأقل.",
            );
        }

        User::query()->create([
            'name' => 'صاحب المصنع',
            'username' => $username,
            'password' => Hash::make($password),
            'role' => 'owner',
            'is_active' => true,
        ]);
    }
}
