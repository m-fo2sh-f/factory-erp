<?php

declare(strict_types=1);

namespace App\Support\Sequences;

use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class NumberSequenceService implements NumberSequenceInterface
{
    public function next(string $key, string $prefix = '', int $padLength = 6, string $separator = '-'): string
    {
        if (trim($key) === '') {
            throw new InvalidArgumentException('مفتاح التسلسل لا يمكن أن يكون فارغاً.');
        }

        return DB::transaction(function () use ($key, $prefix, $padLength, $separator): string {
            // Acquire LOCK_X directly on pre-seeded keys to avoid InnoDB INSERT IGNORE (LOCK_S -> LOCK_X) deadlocks.
            $row = DB::table('number_sequences')
                ->where('key', $key)
                ->lockForUpdate()
                ->first();

            if ($row === null) {
                DB::table('number_sequences')->insertOrIgnore([
                    'key' => $key,
                    'prefix' => $prefix,
                    'last_number' => 0,
                    'updated_at' => now(),
                ]);

                $row = DB::table('number_sequences')
                    ->where('key', $key)
                    ->lockForUpdate()
                    ->first();
            }

            $nextNumber = ((int) ($row->last_number ?? 0)) + 1;

            DB::table('number_sequences')
                ->where('key', $key)
                ->update([
                    'last_number' => $nextNumber,
                    'updated_at' => now(),
                ]);

            $padded = str_pad((string) $nextNumber, $padLength, '0', STR_PAD_LEFT);

            return $prefix === '' ? $padded : "{$prefix}{$separator}{$padded}";
        });
    }
}
