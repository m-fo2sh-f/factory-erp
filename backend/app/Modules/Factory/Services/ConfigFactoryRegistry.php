<?php

declare(strict_types=1);

namespace App\Modules\Factory\Services;

use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use InvalidArgumentException;
use RuntimeException;

final class ConfigFactoryRegistry implements FactoryRegistryInterface
{
    /**
     * @return array<int, string>
     */
    public function availableKeys(): array
    {
        return array_keys($this->factoryConfigs());
    }

    public function isValidKey(?string $key): bool
    {
        if ($key === null || $key === '') {
            return false;
        }

        return array_key_exists($key, $this->factoryConfigs());
    }

    /**
     * @return array<string, mixed>
     */
    public function configFor(string $key): array
    {
        $configs = $this->factoryConfigs();

        if (! array_key_exists($key, $configs)) {
            throw new InvalidArgumentException("المصنع [{$key}] غير معرف في الإعدادات.");
        }

        return $configs[$key];
    }

    public function connectionFor(string $key): string
    {
        return (string) $this->configFor($key)['connection'];
    }

    public function assertDistinctDatabases(): void
    {
        $seen = [];

        foreach ($this->availableKeys() as $key) {
            $connectionName = $this->connectionFor($key);
            $dbConfig = config("database.connections.{$connectionName}");

            if (! is_array($dbConfig) || ($dbConfig['driver'] ?? null) === 'sqlite') {
                continue;
            }

            $url = trim((string) ($dbConfig['url'] ?? ''));
            $signature = $url !== ''
                ? 'url|'.strtolower($url)
                : implode('|', [
                    (string) ($dbConfig['driver'] ?? ''),
                    (string) ($dbConfig['host'] ?? ''),
                    (string) ($dbConfig['port'] ?? ''),
                    (string) ($dbConfig['database'] ?? ''),
                ]);

            if (isset($seen[$signature])) {
                throw new RuntimeException(
                    "تعارض في العزل: المصنع [{$key}] والمصنع [{$seen[$signature]}] يشتركان في نفس قاعدة البيانات.",
                );
            }

            $seen[$signature] = $key;
        }
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function factoryConfigs(): array
    {
        /** @var array<string, array<string, mixed>> $configs */
        $configs = config('factories.connections', []);

        return $configs;
    }
}
