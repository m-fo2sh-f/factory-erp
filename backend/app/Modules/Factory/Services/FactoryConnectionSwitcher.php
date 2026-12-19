<?php

declare(strict_types=1);

namespace App\Modules\Factory\Services;

use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryContextInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use Illuminate\Contracts\Auth\Factory as AuthFactory;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class FactoryConnectionSwitcher implements FactoryConnectionSwitcherInterface
{
    public function __construct(
        private readonly FactoryRegistryInterface $registry,
        private readonly FactoryContextInterface $context,
        private readonly AuthFactory $auth,
    ) {}

    public function useFactory(string $key): string
    {
        $this->registry->assertDistinctDatabases();
        $connection = $this->registry->connectionFor($key);
        $currentKey = $this->context->key();

        if ($currentKey !== null && $currentKey !== $key) {
            $currentConnection = $this->context->connection();
            if ($currentConnection !== null && DB::connection($currentConnection)->transactionLevel() > 0) {
                throw new RuntimeException('لا يمكن تبديل قاعدة بيانات المصنع أثناء معاملة مالية مفتوحة.');
            }
        }

        Config::set('database.default', $connection);
        DB::setDefaultConnection($connection);
        $this->context->set($key, $connection);
        $this->auth->forgetGuards();

        return $connection;
    }
}
