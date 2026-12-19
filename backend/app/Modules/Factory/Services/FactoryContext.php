<?php

declare(strict_types=1);

namespace App\Modules\Factory\Services;

use App\Modules\Factory\Contracts\FactoryContextInterface;
use RuntimeException;

final class FactoryContext implements FactoryContextInterface
{
    private ?string $key = null;

    private ?string $connection = null;

    public function set(string $key, string $connection): void
    {
        $this->key = $key;
        $this->connection = $connection;
    }

    public function key(): ?string
    {
        return $this->key;
    }

    public function connection(): ?string
    {
        return $this->connection;
    }

    public function storageDirectory(): string
    {
        if ($this->key === null) {
            throw new RuntimeException('لم يتم تحديد المصنع النشط في السياق الحالي.');
        }

        return "private/{$this->key}";
    }

    public function clear(): void
    {
        $this->key = null;
        $this->connection = null;
    }
}
