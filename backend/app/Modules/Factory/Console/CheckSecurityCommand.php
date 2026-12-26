<?php

declare(strict_types=1);

namespace App\Modules\Factory\Console;

use App\Modules\Auth\Models\User;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;

final class CheckSecurityCommand extends Command
{
    private const array KNOWN_WEAK = ['123456', '12345678', 'password', 'admin', 'admin123', 'qwerty'];

    protected $signature = 'factories:check-security';

    protected $description = 'Check active owner accounts for known weak passwords and insecure runtime flags without printing any secret.';

    public function handle(
        FactoryRegistryInterface $registry,
        FactoryConnectionSwitcherInterface $switcher,
    ): int {
        $issues = 0;

        if (app()->environment('production') && config('app.debug') === true) {
            $issues++;
            $this->error('[APP_DEBUG] APP_DEBUG is enabled in production.');
        }

        foreach ($registry->availableKeys() as $factoryKey) {
            $switcher->useFactory($factoryKey);
            $users = User::query()->where('is_active', true)->get(['id', 'username', 'role', 'password']);
            foreach ($users as $user) {
                if (! in_array((string) $user->role, ['owner', 'operator'], true)) {
                    $issues++;
                    $this->error("[{$factoryKey}] User #{$user->id} ({$user->username}) has invalid role.");
                }
                foreach (self::KNOWN_WEAK as $candidate) {
                    if (Hash::check($candidate, (string) $user->password)) {
                        $issues++;
                        $this->error("[{$factoryKey}] User #{$user->id} ({$user->username}) uses a KNOWN WEAK password — rotate immediately.");
                        break;
                    }
                }
            }
        }

        if ($issues > 0) {
            $this->error("Security check FAILED with {$issues} finding(s).");

            return self::FAILURE;
        }

        $this->info('Security check PASSED: 0 findings.');

        return self::SUCCESS;
    }
}
