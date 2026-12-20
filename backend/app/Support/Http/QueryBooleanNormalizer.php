<?php

declare(strict_types=1);

namespace App\Support\Http;

final class QueryBooleanNormalizer
{
    /**
     * Converts query-string 'true'/'false' strings to '1'/'0' so Laravel's boolean rule accepts Axios query params.
     *
     * @param  array<string, mixed>  $input
     * @param  list<string>  $keys
     * @return array<string, string>
     */
    public static function normalize(array $input, array $keys): array
    {
        $normalized = [];

        foreach ($keys as $key) {
            if (! array_key_exists($key, $input) || ! is_string($input[$key])) {
                continue;
            }

            $lower = strtolower(trim($input[$key]));
            if ($lower === 'true') {
                $normalized[$key] = '1';
            } elseif ($lower === 'false') {
                $normalized[$key] = '0';
            }
        }

        return $normalized;
    }
}
