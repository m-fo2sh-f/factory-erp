<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\Concerns\UsesMultiFactoryDatabases;
use Tests\TestCase;

class FactoryCommandsTest extends TestCase
{
    use UsesMultiFactoryDatabases;

    public function test_artisan_migrate_and_seed_commands_work_and_reject_invalid_factory(): void
    {
        $this->artisan('factories:migrate', ['--fresh' => true, '--seed' => true])
            ->assertExitCode(0);

        $this->artisan('factories:seed', ['--factory' => 'factory_2'])
            ->assertExitCode(0);

        $this->artisan('factories:migrate', ['--factory' => 'invalid_factory'])
            ->assertExitCode(1);

        $this->artisan('factories:seed', ['--factory' => 'invalid_factory'])
            ->assertExitCode(1);
    }

    public function test_prevents_switching_factory_inside_open_database_transaction(): void
    {
        $this->setUpMultiFactories();

        /** @var FactoryConnectionSwitcherInterface $switcher */
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');

        DB::connection('factory_1')->beginTransaction();
        try {
            $this->expectException(RuntimeException::class);
            $switcher->useFactory('factory_2');
        } finally {
            DB::connection('factory_1')->rollBack();
        }
    }

    public function test_asserts_distinct_mysql_databases_across_factories(): void
    {
        Config::set('database.connections.factory_1', [
            'driver' => 'mysql',
            'host' => '127.0.0.1',
            'port' => '3306',
            'database' => 'same_db',
        ]);
        Config::set('database.connections.factory_2', [
            'driver' => 'mysql',
            'host' => '127.0.0.1',
            'port' => '3306',
            'database' => 'same_db',
        ]);

        /** @var FactoryRegistryInterface $registry */
        $registry = $this->app->make(FactoryRegistryInterface::class);

        $this->expectException(RuntimeException::class);
        $registry->assertDistinctDatabases();
    }
}
