<?php

declare(strict_types=1);

namespace App\Modules\Settings\Services;

use App\Modules\Factory\Contracts\FactoryDisplayProfileReaderInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PDOException;

final class DatabaseFactoryDisplayProfileReader implements FactoryDisplayProfileReaderInterface
{
    public function __construct(
        private readonly FactoryRegistryInterface $registry,
    ) {}

    /**
     * @return array{name: string, subtitle: ?string}
     */
    public function readProfile(string $factoryKey): array
    {
        $config = $this->registry->configFor($factoryKey);
        $name = (string) $config['default_name'];
        $subtitle = isset($config['default_subtitle']) ? (string) $config['default_subtitle'] : null;

        try {
            $connection = $this->registry->connectionFor($factoryKey);
            if (Schema::connection($connection)->hasTable('factory_settings')) {
                $row = DB::connection($connection)
                    ->table('factory_settings')
                    ->select(['factory_name', 'subtitle'])
                    ->orderBy('id')
                    ->first();

                if ($row !== null && filled($row->factory_name)) {
                    $name = (string) $row->factory_name;
                    $subtitle = $row->subtitle !== null ? (string) $row->subtitle : null;
                }
            }
        } catch (PDOException|QueryException) {
            // Gracefully fall back to configured defaults if DB is not initialized yet.
        }

        return [
            'name' => $name,
            'subtitle' => $subtitle,
        ];
    }
}
