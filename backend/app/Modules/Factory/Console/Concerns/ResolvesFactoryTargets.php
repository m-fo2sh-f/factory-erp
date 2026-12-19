<?php

declare(strict_types=1);

namespace App\Modules\Factory\Console\Concerns;

use App\Modules\Factory\Contracts\FactoryRegistryInterface;

trait ResolvesFactoryTargets
{
    /**
     * @return array<int, string>|null
     */
    protected function resolveFactoryTargets(FactoryRegistryInterface $registry): ?array
    {
        $single = $this->option('factory');
        if (! is_string($single) || $single === '') {
            return $registry->availableKeys();
        }

        if (! $registry->isValidKey($single)) {
            $this->error("معرف المصنع [{$single}] غير صالح.");

            return null;
        }

        return [$single];
    }
}
