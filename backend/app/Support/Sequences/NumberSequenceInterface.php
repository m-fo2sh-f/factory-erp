<?php

declare(strict_types=1);

namespace App\Support\Sequences;

interface NumberSequenceInterface
{
    public function next(string $key, string $prefix = '', int $padLength = 6, string $separator = '-'): string;
}
