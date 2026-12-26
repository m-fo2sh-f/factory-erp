<?php

declare(strict_types=1);

namespace App\Modules\Factory\Console;

use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

final class CleanupIdempotencyKeysCommand extends Command
{
    protected $signature = 'factories:cleanup-idempotency';

    protected $description = 'Purge expired idempotency_keys records across all factory databases.';

    public function handle(
        FactoryRegistryInterface $registry,
        FactoryConnectionSwitcherInterface $switcher,
    ): int {
        foreach ($registry->availableKeys() as $factoryKey) {
            $switcher->useFactory($factoryKey);
            $deleted = DB::table('idempotency_keys')
                ->where('expires_at', '<', now())
                ->delete();
            $this->info("[{$factoryKey}] Purged {$deleted} expired idempotency key(s).");
        }

        return self::SUCCESS;
    }
}
