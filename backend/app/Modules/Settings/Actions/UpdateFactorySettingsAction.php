<?php

declare(strict_types=1);

namespace App\Modules\Settings\Actions;

use App\Modules\Settings\Contracts\FactorySettingsProviderInterface;
use App\Modules\Settings\Models\FactorySetting;
use App\Support\Audit\AuditLogger;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class UpdateFactorySettingsAction
{
    public function __construct(
        private readonly FactorySettingsProviderInterface $settingsProvider,
    ) {}

    /**
     * @param  array{factory_name: string, subtitle?: ?string, management_line?: ?string, phones?: ?string, address?: ?string, invoice_footer_notes?: ?string, period_closed_through?: ?string, reopen_reason?: ?string}  $data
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

            $prevPeriod = $locked->period_closed_through?->format('Y-m-d');
            $before = [
                'factory_name' => $locked->factory_name,
                'management_line' => $locked->management_line,
                'period_closed_through' => $prevPeriod,
            ];

            $nextPeriod = array_key_exists('period_closed_through', $data)
                ? StringNormalizer::nullableTrim($data['period_closed_through'])
                : $prevPeriod;
            $reopenReason = StringNormalizer::nullableTrim($data['reopen_reason'] ?? null);

            // Monotone period lock: reopening or moving period_closed_through backwards requires explicit reason & audit
            $isReopening = $prevPeriod !== null && ($nextPeriod === null || $nextPeriod < $prevPeriod);
            if ($isReopening && ($reopenReason === null || mb_strlen($reopenReason) < 10)) {
                throw ValidationException::withMessages([
                    'period_closed_through' => ['لا يمكن فتح أو إرجاع تاريخ إقفال الفترة المحاسبية بدون كتابة سبب موثق (10 أحرف على الأقل في reopen_reason)'],
                ]);
            }

            $locked->update([
                'factory_name' => trim($data['factory_name']),
                'subtitle' => StringNormalizer::nullableTrim($data['subtitle'] ?? null),
                'management_line' => array_key_exists('management_line', $data)
                    ? StringNormalizer::nullableTrim($data['management_line'])
                    : $locked->management_line,
                'phones' => StringNormalizer::nullableTrim($data['phones'] ?? null),
                'address' => StringNormalizer::nullableTrim($data['address'] ?? null),
                'invoice_footer_notes' => StringNormalizer::nullableTrim($data['invoice_footer_notes'] ?? null),
                'period_closed_through' => $nextPeriod,
            ]);

            AuditLogger::log(
                action: $isReopening ? 'settings.period_reopened' : 'settings.updated',
                entityType: 'factory_settings',
                entityId: $locked->id,
                userId: request()->user()?->id ? (int) request()->user()->id : null,
                reason: $reopenReason,
                before: $before,
                after: [
                    'factory_name' => $locked->factory_name,
                    'management_line' => $locked->management_line,
                    'period_closed_through' => $nextPeriod,
                ],
            );

            return $locked->refresh();
        });
    }
}
