<?php

declare(strict_types=1);

namespace App\Modules\Factory\Services;

use App\Modules\Factory\Contracts\FactoryDisplayProfileReaderInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;

final class FactoryDirectoryService
{
    public function __construct(
        private readonly FactoryRegistryInterface $registry,
        private readonly FactoryDisplayProfileReaderInterface $profileReader,
    ) {}

    /**
     * @return array<int, array{key: string, name: string, subtitle: ?string}>
     */
    public function list(): array
    {
        $result = [];

        foreach ($this->registry->availableKeys() as $key) {
            $profile = $this->profileReader->readProfile($key);
            $result[] = [
                'key' => $key,
                'name' => $profile['name'],
                'subtitle' => $profile['subtitle'],
            ];
        }

        return $result;
    }
}
