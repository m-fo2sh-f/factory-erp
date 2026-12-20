<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Factory\Services\FactorySeedingOrchestrator;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(
        FactoryRegistryInterface $registry,
        FactorySeedingOrchestrator $seedingOrchestrator,
    ): void {
        foreach ($registry->availableKeys() as $factoryKey) {
            $seedingOrchestrator->seed($factoryKey);
        }
    }
}
