<?php

declare(strict_types=1);

namespace App\Modules\Factory\Console;

use App\Modules\Factory\Console\Concerns\ResolvesFactoryTargets;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Factory\Services\DemoFactoryDataSeeder;
use App\Modules\Factory\Services\FactorySeedingOrchestrator;
use Illuminate\Console\Command;

final class SeedDemoFactoriesCommand extends Command
{
    use ResolvesFactoryTargets;

    protected $signature = 'factories:seed-demo
        {--factory= : Seed demo data only for a specific factory key (factory_1 or factory_2)}';

    protected $description = 'Seed realistic mock garment factory data for testing (safe: skips non-empty factories)';

    public function handle(
        FactoryRegistryInterface $registry,
        FactorySeedingOrchestrator $seedingOrchestrator,
        FactoryConnectionSwitcherInterface $switcher,
        DemoFactoryDataSeeder $demoSeeder,
    ): int {
        $targets = $this->resolveFactoryTargets($registry);
        if ($targets === null) {
            return self::FAILURE;
        }

        foreach ($targets as $key) {
            $seedingOrchestrator->seed($key);
            $switcher->useFactory($key);

            $seeded = $demoSeeder->seed();
            if ($seeded) {
                $this->info("تم إضافة بيانات تجريبية كاملة داخل [{$key}].");
            } else {
                $this->warn("تم تخطي [{$key}] لأنه يحتوي بالفعل على بيانات (للحماية من التكرار).");
            }
        }

        return self::SUCCESS;
    }
}
