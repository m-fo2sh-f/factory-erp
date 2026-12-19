<?php

declare(strict_types=1);

namespace App\Modules\Settings\Actions;

use App\Modules\Settings\Contracts\FactorySettingsProviderInterface;
use App\Modules\Settings\Models\FactorySetting;
use Illuminate\Support\Facades\DB;

final class UpdateFactorySettingsAction
{
    public function __construct(
        private readonly FactorySettingsProviderInterface $settingsProvider,
    ) {}

    /**
     * @param  array{factory_name: string, subtitle?: ?string, phones?: ?string, address?: ?string, invoice_footer_notes?: ?string}  $data
     */
    public function execute(array $data): FactorySetting
    {
        return DB::transaction(function () use ($data): FactorySetting {
            $current = $this->settingsProvider->getOrCreateCurrent();

            /** @var FactorySetting $locked */
            $locked = FactorySetting::query()
                ->where('id', $current->id)
                ->lockForUpdate()
                ->firstOrFail();

            $locked->update([
                'factory_name' => trim($data['factory_name']),
                'subtitle' => $this->nullableTrim($data['subtitle'] ?? null),
                'phones' => $this->nullableTrim($data['phones'] ?? null),
                'address' => $this->nullableTrim($data['address'] ?? null),
                'invoice_footer_notes' => $this->nullableTrim($data['invoice_footer_notes'] ?? null),
            ]);

            return $locked->refresh();
        });
    }

    private function nullableTrim(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
