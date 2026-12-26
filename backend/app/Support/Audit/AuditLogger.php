<?php

declare(strict_types=1);

namespace App\Support\Audit;

use Illuminate\Support\Facades\DB;

final class AuditLogger
{
    /** @var list<string> */
    private const array REDACTED_KEYS = ['password', 'password_confirmation', 'current_password', 'token'];

    /**
     * @param  array<string, mixed>|null  $before
     * @param  array<string, mixed>|null  $after
     */
    public static function log(
        string $action,
        string $entityType,
        ?int $entityId = null,
        ?int $userId = null,
        ?string $reason = null,
        ?array $before = null,
        ?array $after = null,
    ): void {
        DB::table('audit_logs')->insert([
            'user_id' => $userId,
            'action' => $action,
            'entity_type' => $entityType,
            'entity_id' => $entityId,
            'reason' => $reason !== null ? mb_substr(trim($reason), 0, 255) : null,
            'before_state' => $before !== null ? json_encode(self::redact($before), JSON_UNESCAPED_UNICODE) : null,
            'after_state' => $after !== null ? json_encode(self::redact($after), JSON_UNESCAPED_UNICODE) : null,
            'ip_address' => request()->ip(),
            'created_at' => now(),
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private static function redact(array $data): array
    {
        $clean = [];
        foreach ($data as $k => $v) {
            if (in_array(strtolower((string) $k), self::REDACTED_KEYS, true)) {
                $clean[$k] = '[REDACTED]';
            } elseif (is_array($v)) {
                $clean[$k] = self::redact($v);
            } else {
                $clean[$k] = $v;
            }
        }

        return $clean;
    }
}
