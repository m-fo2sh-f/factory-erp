<?php

declare(strict_types=1);

namespace App\Support\Accounting;

use App\Modules\Settings\Models\FactorySetting;
use Carbon\CarbonInterface;
use Illuminate\Validation\ValidationException;

final class DatePolicyGuard
{
    public static function assertAllowed(string $date, string $fieldName = 'invoice_date', bool $allowFuture = false): void
    {
        if ($date < '2020-01-01') {
            throw ValidationException::withMessages([
                $fieldName => ['التاريخ المدخل قديم جداً وغير منطقي'],
            ]);
        }

        $today = now()->toDateString();
        if (! $allowFuture && $date > $today) {
            throw ValidationException::withMessages([
                $fieldName => ["لا يمكن تسجيل حركة بتاريخ مستقبلي ({$date})"],
            ]);
        }

        $closedThrough = self::closedThroughDate();
        if ($closedThrough !== null && $date <= $closedThrough) {
            throw ValidationException::withMessages([
                $fieldName => ["هذه الفترة المحاسبية مقفلة حتى تاريخ {$closedThrough} — لا يمكن إضافة أو إلغاء حركات بها"],
            ]);
        }
    }

    public static function assertPeriodOpenForCancel(string $documentDate, string $fieldName = 'invoice'): void
    {
        $closedThrough = self::closedThroughDate();
        if ($closedThrough !== null && $documentDate <= $closedThrough) {
            throw ValidationException::withMessages([
                $fieldName => ["لا يمكن إلغاء مستند بتاريخ {$documentDate} لأنه يقع داخل فترة مقفلة حتى {$closedThrough} — سجّل مرتجعاً أو قيداً عكسياً بتاريخ مفتوح"],
            ]);
        }
    }

    private static function closedThroughDate(): ?string
    {
        $raw = FactorySetting::query()->value('period_closed_through');
        if ($raw instanceof CarbonInterface) {
            return $raw->format('Y-m-d');
        }
        if (is_string($raw) && trim($raw) !== '') {
            return substr(trim($raw), 0, 10);
        }

        return null;
    }
}
