<?php

declare(strict_types=1);

namespace App\Modules\Factory\Contracts;

interface FactoryDisplayProfileReaderInterface
{
    /**
     * @return array{name: string, subtitle: ?string}
     */
    public function readProfile(string $factoryKey): array;
}
