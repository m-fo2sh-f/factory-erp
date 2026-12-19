<?php

declare(strict_types=1);

namespace App\Modules\Factory\Console;

use App\Modules\Factory\Console\Concerns\ResolvesFactoryTargets;
use App\Modules\Factory\Contracts\FactoryDatabaseProvisionerInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Factory\Services\FactorySeedingOrchestrator;
use Illuminate\Console\Command;

final class MigrateFactoriesCommand extends Command
{
    use ResolvesFactoryTargets;

    protected $signature = 'factories:migrate
        {--fresh : Drop all tables and re-run all migrations}
        {--seed : Seed initial owner user and factory settings after migrating}
        {--factory= : Migrate only a specific factory key (factory_1 or factory_2)}';

    protected $description = 'Run database migrations across isolated factory databases';

    public function handle(
        FactoryRegistryInterface $registry,
        FactoryDatabaseProvisionerInterface $provisioner,
        FactorySeedingOrchestrator $seedingOrchestrator,
    ): int {
        $targets = $this->resolveFactoryTargets($registry);
        if ($targets === null) {
            return self::FAILURE;
        }

        $fresh = (bool) $this->option('fresh');
        $seed = (bool) $this->option('seed');

        foreach ($targets as $key) {
            $this->info("تشغيل التهجير لقاعدة بيانات [{$key}]...");
            $provisioner->migrateFactory($key, $fresh);

            if ($seed) {
                $seedingOrchestrator->seed($key);
                $this->info("تم تأسيس البيانات الأولية للمصنع [{$key}].");
            }
        }

        $this->info('اكتملت تهيئة قواعد بيانات المصانع بنجاح.');

        return self::SUCCESS;
    }
}
