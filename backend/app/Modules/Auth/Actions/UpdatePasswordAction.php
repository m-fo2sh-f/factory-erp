<?php

declare(strict_types=1);

namespace App\Modules\Auth\Actions;

use App\Modules\Auth\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

final class UpdatePasswordAction
{
    public function execute(User $user, string $currentPassword, string $newPassword): void
    {
        $currentToken = $user->currentAccessToken();
        $currentTokenId = $currentToken !== null && isset($currentToken->id) ? $currentToken->id : null;

        DB::transaction(function () use ($user, $currentPassword, $newPassword, $currentTokenId): void {
            /** @var User $lockedUser */
            $lockedUser = User::query()
                ->where('id', $user->id)
                ->lockForUpdate()
                ->firstOrFail();

            if (! Hash::check($currentPassword, $lockedUser->password)) {
                throw ValidationException::withMessages([
                    'current_password' => ['كلمة المرور الحالية غير صحيحة'],
                ]);
            }

            $lockedUser->update([
                'password' => $newPassword,
            ]);

            $tokensQuery = $lockedUser->tokens();
            if ($currentTokenId !== null) {
                $tokensQuery->where('id', '!=', $currentTokenId);
            }
            $tokensQuery->delete();
        });
    }
}
