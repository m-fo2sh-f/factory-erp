<?php

declare(strict_types=1);

namespace App\Modules\Auth\Actions;

use App\Modules\Auth\Models\User;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Factory\Contracts\FactorySeederContract;
use Illuminate\Support\Facades\Hash;

final class SeedFactoryOwnerAction implements FactorySeederContract
{
    public function __construct(
        private readonly FactoryRegistryInterface $registry,
    ) {}

    public function seed(string $factoryKey): void
    {
        $config = $this->registry->configFor($factoryKey);
        $username = (string) $config['default_username'];

        User::query()->firstOrCreate(
            ['username' => $username],
            [
                'name' => 'صاحب المصنع',
                'password' => Hash::make((string) $config['default_password']),
                'is_active' => true,
            ],
        );
    }
}
