<?php

declare(strict_types=1);

namespace App\Modules\Factory\Contracts;

interface FactoryContextInterface
{
    public function set(string $key, string $connection): void;

    public function key(): ?string;

    public function connection(): ?string;

    public function storageDirectory(): string;

    public function clear(): void;
}
