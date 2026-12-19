<?php

declare(strict_types=1);

namespace App\Modules\Settings\Actions;

use App\Modules\Factory\Contracts\FactoryContextInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Settings\Contracts\FactorySettingsProviderInterface;
use App\Modules\Settings\Models\FactorySetting;
use Illuminate\Support\Facades\DB;

final class GetFactorySettingsAction implements FactorySettingsProviderInterface
{
    public function __construct(
        private readonly FactoryContextInterface $context,
        private readonly FactoryRegistryInterface $registry,
    ) {}

    public function getOrCreateCurrent(): FactorySetting
    {
        $existing = FactorySetting::query()->orderBy('id')->first();
        if ($existing !== null) {
            return $existing;
        }

        return DB::transaction(function (): FactorySetting {
            $locked = FactorySetting::query()->orderBy('id')->lockForUpdate()->first();
            if ($locked !== null) {
                return $locked;
            }

            $key = $this->context->key();
            $defaults = $key !== null && $this->registry->isValidKey($key)
                ? $this->registry->configFor($key)
                : [];

            return FactorySetting::query()->create([
                'factory_name' => (string) ($defaults['default_name'] ?? 'مصنع الطنطاوي'),
                'subtitle' => isset($defaults['default_subtitle']) ? (string) $defaults['default_subtitle'] : null,
                'phones' => null,
                'address' => isset($defaults['default_address']) ? (string) $defaults['default_address'] : null,
                'invoice_footer_notes' => null,
            ]);
        });
    }
}
