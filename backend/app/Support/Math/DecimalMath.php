<?php

declare(strict_types=1);

namespace App\Support\Math;

use InvalidArgumentException;

final class DecimalMath
{
    public const int MONEY_SCALE = 2;

    public const int QTY_SCALE = 3;

    public const int COST_SCALE = 4;

    public const string MAX_MONEY = '9999999999.99';

    public const string MAX_QTY = '999999999.999';

    public const string MAX_COST = '9999999999.9999';

    private const int MIN_DIV_SCALE = 12;

    public static function money(string|int $value): string
    {
        return self::roundHalfUp(self::normalize($value), self::MONEY_SCALE);
    }

    public static function qty(string|int $value): string
    {
        return self::roundHalfUp(self::normalize($value), self::QTY_SCALE);
    }

    public static function cost(string|int $value): string
    {
        return self::roundHalfUp(self::normalize($value), self::COST_SCALE);
    }

    public static function addMoney(string|int $left, string|int $right): string
    {
        return self::add($left, $right, self::MONEY_SCALE);
    }

    public static function subMoney(string|int $left, string|int $right): string
    {
        return self::sub($left, $right, self::MONEY_SCALE);
    }

    public static function mulMoney(string|int $left, string|int $right): string
    {
        return self::mul($left, $right, self::MONEY_SCALE);
    }

    public static function divMoney(string|int $left, string|int $right): string
    {
        return self::div($left, $right, self::MONEY_SCALE);
    }

    /**
     * @param  iterable<int|string>  $values
     */
    public static function sumMoney(iterable $values): string
    {
        return self::sum($values, self::MONEY_SCALE);
    }

    public static function addQty(string|int $left, string|int $right): string
    {
        return self::add($left, $right, self::QTY_SCALE);
    }

    public static function subQty(string|int $left, string|int $right): string
    {
        return self::sub($left, $right, self::QTY_SCALE);
    }

    public static function mulQty(string|int $left, string|int $right): string
    {
        return self::mul($left, $right, self::QTY_SCALE);
    }

    public static function divQty(string|int $left, string|int $right): string
    {
        return self::div($left, $right, self::QTY_SCALE);
    }

    /**
     * @param  iterable<int|string>  $values
     */
    public static function sumQty(iterable $values): string
    {
        return self::sum($values, self::QTY_SCALE);
    }

    public static function costPerUnit(string|int $totalCost, string|int $quantity): string
    {
        return self::div($totalCost, $quantity, self::COST_SCALE);
    }

    public static function add(string|int $left, string|int $right, int $scale = self::MONEY_SCALE): string
    {
        self::assertScale($scale);
        $a = self::normalize($left);
        $b = self::normalize($right);
        $calcScale = max(self::fractionDigits($a), self::fractionDigits($b), $scale);

        return self::roundHalfUp(bcadd($a, $b, $calcScale), $scale);
    }

    public static function sub(string|int $left, string|int $right, int $scale = self::MONEY_SCALE): string
    {
        self::assertScale($scale);
        $a = self::normalize($left);
        $b = self::normalize($right);
        $calcScale = max(self::fractionDigits($a), self::fractionDigits($b), $scale);

        return self::roundHalfUp(bcsub($a, $b, $calcScale), $scale);
    }

    public static function mul(string|int $left, string|int $right, int $scale = self::MONEY_SCALE): string
    {
        self::assertScale($scale);
        $a = self::normalize($left);
        $b = self::normalize($right);
        $calcScale = self::fractionDigits($a) + self::fractionDigits($b);

        return self::roundHalfUp(bcmul($a, $b, $calcScale), $scale);
    }

    public static function div(string|int $left, string|int $right, int $scale = self::MONEY_SCALE): string
    {
        self::assertScale($scale);
        $a = self::normalize($left);
        $divisor = self::normalize($right);
        if (bccomp($divisor, '0', self::fractionDigits($divisor)) === 0) {
            throw new InvalidArgumentException('لا يمكن القسمة على صفر في العمليات الحسابية');
        }

        $calcScale = max(self::MIN_DIV_SCALE, $scale + 4, self::fractionDigits($a) + 4);

        return self::roundHalfUp(bcdiv($a, $divisor, $calcScale), $scale);
    }

    /**
     * @param  iterable<int|string>  $values
     */
    public static function sum(iterable $values, int $scale = self::MONEY_SCALE): string
    {
        self::assertScale($scale);
        $normalized = [];
        $calcScale = $scale;

        foreach ($values as $value) {
            $item = self::normalize($value);
            $normalized[] = $item;
            $calcScale = max($calcScale, self::fractionDigits($item));
        }

        $total = '0';
        foreach ($normalized as $item) {
            $total = bcadd($total, $item, $calcScale);
        }

        return self::roundHalfUp($total, $scale);
    }

    public static function compare(string|int $left, string|int $right): int
    {
        $a = self::normalize($left);
        $b = self::normalize($right);
        $compareScale = max(self::fractionDigits($a), self::fractionDigits($b));

        return bccomp($a, $b, $compareScale);
    }

    public static function gt(string|int $left, string|int $right): bool
    {
        return self::compare($left, $right) > 0;
    }

    public static function gte(string|int $left, string|int $right): bool
    {
        return self::compare($left, $right) >= 0;
    }

    public static function lt(string|int $left, string|int $right): bool
    {
        return self::compare($left, $right) < 0;
    }

    public static function lte(string|int $left, string|int $right): bool
    {
        return self::compare($left, $right) <= 0;
    }

    public static function eq(string|int $left, string|int $right): bool
    {
        return self::compare($left, $right) === 0;
    }

    public static function isZero(string|int $value): bool
    {
        return self::compare($value, '0') === 0;
    }

    public static function isPositive(string|int $value): bool
    {
        return self::compare($value, '0') > 0;
    }

    public static function isNegative(string|int $value): bool
    {
        return self::compare($value, '0') < 0;
    }

    public static function isWholeNumber(string|int $value): bool
    {
        $normalized = self::normalize($value);
        $pos = strpos($normalized, '.');
        if ($pos === false) {
            return true;
        }

        return (bool) preg_match('/^0+$/', substr($normalized, $pos + 1));
    }

    public static function exceedsMaxMoney(string|int $value): bool
    {
        return self::gt($value, self::MAX_MONEY);
    }

    public static function exceedsMaxCost(string|int $value): bool
    {
        return self::gt($value, self::MAX_COST);
    }

    public static function min(string|int $left, string|int $right, int $scale = self::QTY_SCALE): string
    {
        self::assertScale($scale);
        $a = self::normalize($left);
        $b = self::normalize($right);

        return self::compare($a, $b) <= 0
            ? self::roundHalfUp($a, $scale)
            : self::roundHalfUp($b, $scale);
    }

    public static function roundHalfUp(string $value, int $scale): string
    {
        self::assertScale($scale);

        $normalized = self::normalize($value);
        $isNegative = str_starts_with($normalized, '-');
        $unsigned = $isNegative ? substr($normalized, 1) : $normalized;

        [$integerPart, $fractionPart] = array_pad(explode('.', $unsigned, 2), 2, '');
        $paddedFraction = str_pad($fractionPart, $scale + 1, '0');
        $keptFraction = $scale === 0 ? '' : substr($paddedFraction, 0, $scale);
        $nextDigit = (int) ($paddedFraction[$scale] ?? '0');

        $base = $scale === 0 ? $integerPart : "{$integerPart}.{$keptFraction}";

        if ($nextDigit >= 5) {
            $increment = $scale === 0 ? '1' : '0.'.str_repeat('0', $scale - 1).'1';
            $base = bcadd($base, $increment, $scale);
        } else {
            $base = bcadd($base, '0', $scale);
        }

        if ($isNegative && bccomp($base, '0', $scale) !== 0) {
            return '-'.$base;
        }

        return $base;
    }

    public static function normalize(string|int $value): string
    {
        $raw = trim((string) $value);
        if ($raw === '') {
            throw new InvalidArgumentException('القيمة الرقمية لا يمكن أن تكون فارغة.');
        }

        if (! preg_match('/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/', $raw)) {
            throw new InvalidArgumentException("قيمة رقمية غير صالحة: {$raw}");
        }

        $sign = '';
        if (str_starts_with($raw, '-')) {
            $sign = '-';
            $raw = substr($raw, 1);
        } elseif (str_starts_with($raw, '+')) {
            $raw = substr($raw, 1);
        }

        if (str_starts_with($raw, '.')) {
            $raw = '0'.$raw;
        }

        [$intPart, $fracPart] = array_pad(explode('.', $raw, 2), 2, '');
        $intPart = ltrim($intPart, '0');
        if ($intPart === '') {
            $intPart = '0';
        }

        $result = $fracPart === '' ? $intPart : "{$intPart}.{$fracPart}";

        if ($sign === '-' && preg_match('/^0(?:\.0+)?$/', $result)) {
            return $result;
        }

        return $sign.$result;
    }

    private static function fractionDigits(string $normalized): int
    {
        $pos = strpos($normalized, '.');

        return $pos === false ? 0 : strlen($normalized) - $pos - 1;
    }

    private static function assertScale(int $scale): void
    {
        if ($scale < 0) {
            throw new InvalidArgumentException('عدد الخانات العشرية يجب ألا يكون سالباً.');
        }
    }
}
