<?php

declare(strict_types=1);

namespace App\Modules\Factory\Console;

use App\Modules\Factory\Console\Concerns\ResolvesFactoryTargets;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Factory\Services\FactorySeedingOrchestrator;
use Illuminate\Console\Command;

final class SeedFactoriesCommand extends Command
{
    use ResolvesFactoryTargets;

    protected $signature = 'factories:seed
        {--factory= : Seed only a specific factory key (factory_1 or factory_2)}';

    protected $description = 'Seed default owner account and factory settings per factory database';

    public function handle(
        FactoryRegistryInterface $registry,
        FactorySeedingOrchestrator $seedingOrchestrator,
    ): int {
        $targets = $this->resolveFactoryTargets($registry);
        if ($targets === null) {
            return self::FAILURE;
        }

        foreach ($targets as $key) {
            $seedingOrchestrator->seed($key);
            $this->info("تم تجهيز حساب المالك وإعدادات [{$key}].");
        }

        return self::SUCCESS;
    }
}
