<?php

declare(strict_types=1);

namespace App\Modules\Factory\Contracts;

interface FactoryConnectionSwitcherInterface
{
    public function useFactory(string $key): string;
}
