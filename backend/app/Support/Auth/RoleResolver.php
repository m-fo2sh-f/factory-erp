<?php

declare(strict_types=1);

namespace App\Support\Auth;

use App\Modules\Auth\Models\User;

/**
 * Central fail-closed role resolver: missing or unknown role ALWAYS resolves to least privilege.
 */
final class RoleResolver
{
    public static function forUserId(int $userId): string
    {
        if ($userId <= 0) {
            return 'none';
        }

        $role = User::query()->whereKey($userId)->value('role');
        if (! is_string($role)) {
            return 'none';
        }

        $clean = trim($role);

        return in_array($clean, ['owner', 'operator'], true) ? $clean : 'none';
    }

    public static function isOwner(int $userId): bool
    {
        return self::forUserId($userId) === 'owner';
    }
}
