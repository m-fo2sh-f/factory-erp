<?php

declare(strict_types=1);

namespace App\Modules\Settings\Actions;

use App\Modules\Factory\Contracts\FactorySeederContract;
use App\Modules\Settings\Contracts\FactorySettingsProviderInterface;

final class SeedFactorySettingsAction implements FactorySeederContract
{
    public function __construct(
        private readonly FactorySettingsProviderInterface $settingsProvider,
    ) {}

    public function seed(string $factoryKey): void
    {
        $this->settingsProvider->getOrCreateCurrent();
    }
}
