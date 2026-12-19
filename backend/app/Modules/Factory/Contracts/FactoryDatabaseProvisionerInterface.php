<?php

declare(strict_types=1);

namespace App\Modules\Factory\Contracts;

interface FactoryDatabaseProvisionerInterface
{
    public function ensureDatabaseExists(string $key): void;

    public function migrateFactory(string $key, bool $fresh = false): void;
}
