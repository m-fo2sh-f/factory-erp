<?php

declare(strict_types=1);

namespace App\Modules\Settings\Actions;

use App\Modules\Settings\Contracts\FactorySettingsProviderInterface;
use App\Modules\Settings\Models\FactorySetting;
use App\Support\Audit\AuditLogger;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;

final class UpdateFactorySettingsAction
{
    public function __construct(
        private readonly FactorySettingsProviderInterface $settingsProvider,
    ) {}

    /**
     * @param  array{factory_name: string, subtitle?: ?string, phones?: ?string, address?: ?string, invoice_footer_notes?: ?string, period_closed_through?: ?string}  $data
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

            $before = [
                'factory_name' => $locked->factory_name,
                'period_closed_through' => $locked->period_closed_through?->format('Y-m-d'),
            ];

            $nextPeriod = array_key_exists('period_closed_through', $data)
                ? StringNormalizer::nullableTrim($data['period_closed_through'])
                : $locked->period_closed_through?->format('Y-m-d');

            $locked->update([
                'factory_name' => trim($data['factory_name']),
                'subtitle' => StringNormalizer::nullableTrim($data['subtitle'] ?? null),
                'phones' => StringNormalizer::nullableTrim($data['phones'] ?? null),
                'address' => StringNormalizer::nullableTrim($data['address'] ?? null),
                'invoice_footer_notes' => StringNormalizer::nullableTrim($data['invoice_footer_notes'] ?? null),
                'period_closed_through' => $nextPeriod,
            ]);

            AuditLogger::log(
                action: 'settings.updated',
                entityType: 'factory_settings',
                entityId: $locked->id,
                userId: request()->user()?->id ? (int) request()->user()->id : null,
                before: $before,
                after: [
                    'factory_name' => $locked->factory_name,
                    'period_closed_through' => $nextPeriod,
                ],
            );

            return $locked->refresh();
        });
    }
}
