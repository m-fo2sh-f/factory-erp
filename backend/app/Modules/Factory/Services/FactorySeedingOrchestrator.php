<?php

declare(strict_types=1);

namespace App\Modules\Factory\Services;

use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryContextInterface;
use App\Modules\Factory\Contracts\FactorySeederContract;

final class FactorySeedingOrchestrator
{
    /**
     * @param  iterable<int, FactorySeederContract>  $seeders
     */
    public function __construct(
        private readonly FactoryConnectionSwitcherInterface $switcher,
        private readonly FactoryContextInterface $context,
        private readonly iterable $seeders,
    ) {}

    public function seed(string $factoryKey): void
    {
        $previousKey = $this->context->key();

        try {
            $this->switcher->useFactory($factoryKey);

            foreach ($this->seeders as $seeder) {
                $seeder->seed($factoryKey);
            }
        } finally {
            if ($previousKey !== null) {
                $this->switcher->useFactory($previousKey);
            }
        }
    }
}
