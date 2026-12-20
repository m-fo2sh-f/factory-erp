<?php

declare(strict_types=1);

namespace App\Modules\Factory\Contracts;

interface FactoryRegistryInterface
{
    /**
     * @return array<int, string>
     */
    public function availableKeys(): array;

    public function isValidKey(?string $key): bool;

    /**
     * @return array<string, mixed>
     */
    public function configFor(string $key): array;

    public function connectionFor(string $key): string;

    public function assertDistinctDatabases(): void;
}
