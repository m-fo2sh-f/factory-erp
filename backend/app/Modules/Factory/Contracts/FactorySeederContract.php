<?php

declare(strict_types=1);

namespace App\Modules\Factory\Contracts;

interface FactorySeederContract
{
    public function seed(string $factoryKey): void;
}
