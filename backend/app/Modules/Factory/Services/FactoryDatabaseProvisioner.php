<?php

declare(strict_types=1);

namespace App\Modules\Factory\Services;

use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryContextInterface;
use App\Modules\Factory\Contracts\FactoryDatabaseProvisionerInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use Illuminate\Support\Facades\Artisan;
use InvalidArgumentException;
use PDO;

final class FactoryDatabaseProvisioner implements FactoryDatabaseProvisionerInterface
{
    public function __construct(
        private readonly FactoryRegistryInterface $registry,
        private readonly FactoryConnectionSwitcherInterface $switcher,
        private readonly FactoryContextInterface $context,
    ) {}

    public function ensureDatabaseExists(string $key): void
    {
        $this->registry->assertDistinctDatabases();
        $connection = $this->registry->connectionFor($key);
        $dbConfig = config("database.connections.{$connection}");

        if (! is_array($dbConfig) || ($dbConfig['driver'] ?? null) !== 'mysql') {
            return;
        }

        $databaseName = (string) ($dbConfig['database'] ?? '');
        if (! preg_match('/^[A-Za-z0-9_]+$/', $databaseName)) {
            throw new InvalidArgumentException("اسم قاعدة البيانات غير صالح: {$databaseName}");
        }

        $unixSocket = (string) ($dbConfig['unix_socket'] ?? '');
        $host = (string) ($dbConfig['host'] ?? '127.0.0.1');
        $port = (string) ($dbConfig['port'] ?? '3306');
        $dsn = $unixSocket !== ''
            ? "mysql:unix_socket={$unixSocket};charset=utf8mb4"
            : "mysql:host={$host};port={$port};charset=utf8mb4";

        $pdo = new PDO(
            $dsn,
            (string) ($dbConfig['username'] ?? 'root'),
            (string) ($dbConfig['password'] ?? ''),
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION],
        );

        $pdo->exec("CREATE DATABASE IF NOT EXISTS `{$databaseName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    }

    public function migrateFactory(string $key, bool $fresh = false): void
    {
        $previousKey = $this->context->key();

        try {
            $this->ensureDatabaseExists($key);
            $connection = $this->switcher->useFactory($key);

            Artisan::call($fresh ? 'migrate:fresh' : 'migrate', [
                '--database' => $connection,
                '--force' => true,
            ]);
        } finally {
            if ($previousKey !== null) {
                $this->switcher->useFactory($previousKey);
            }
        }
    }
}
