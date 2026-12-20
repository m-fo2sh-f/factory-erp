<?php

declare(strict_types=1);

namespace App\Support\Db;

final class SqlLikeEscaper
{
    public const string ESCAPE_CHAR = '!';

    public static function contains(string $term): string
    {
        $escaped = str_replace(
            [self::ESCAPE_CHAR, '%', '_'],
            [self::ESCAPE_CHAR.self::ESCAPE_CHAR, self::ESCAPE_CHAR.'%', self::ESCAPE_CHAR.'_'],
            trim($term),
        );

        return "%{$escaped}%";
    }
}
