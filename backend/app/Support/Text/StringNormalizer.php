<?php

declare(strict_types=1);

namespace App\Support\Text;

final class StringNormalizer
{
    public static function nullableTrim(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
