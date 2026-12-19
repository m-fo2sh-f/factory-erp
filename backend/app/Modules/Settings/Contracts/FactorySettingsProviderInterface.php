<?php

declare(strict_types=1);

namespace App\Modules\Settings\Contracts;

use App\Modules\Settings\Models\FactorySetting;

interface FactorySettingsProviderInterface
{
    public function getOrCreateCurrent(): FactorySetting;
}
