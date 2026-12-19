<?php

declare(strict_types=1);

namespace Tests\Concerns;

use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryDatabaseProvisionerInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Factory\Services\FactorySeedingOrchestrator;

trait UsesMultiFactoryDatabases
{
    protected function setUpMultiFactories(): void
    {
        /** @var FactoryRegistryInterface $registry */
        $registry = $this->app->make(FactoryRegistryInterface::class);
        /** @var FactoryDatabaseProvisionerInterface $provisioner */
        $provisioner = $this->app->make(FactoryDatabaseProvisionerInterface::class);
        /** @var FactorySeedingOrchestrator $seeder */
        $seeder = $this->app->make(FactorySeedingOrchestrator::class);
        /** @var FactoryConnectionSwitcherInterface $switcher */
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);

        foreach ($registry->availableKeys() as $factoryKey) {
            $provisioner->migrateFactory($factoryKey, fresh: true);
            $seeder->seed($factoryKey);
        }

        $switcher->useFactory('factory_1');
    }
}
