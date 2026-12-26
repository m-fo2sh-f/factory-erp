<?php

declare(strict_types=1);

namespace App\Modules\Auth\Controllers;

use App\Modules\Auth\Models\User;
use App\Modules\Auth\Resources\UserResource;
use App\Support\Audit\AuditLogger;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class AuthUsersController
{
    public function index(): JsonResponse
    {
        $users = User::query()->orderBy('id')->get();

        return ApiResponse::success(UserResource::collection($users)->resolve());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'username' => ['required', 'string', 'max:60', 'unique:users,username'],
            'password' => ['required', 'string', 'min:10', 'max:128'],
            'role' => ['required', 'string', Rule::in(['owner', 'operator'])],
        ], [
            'password.min' => 'كلمة المرور يجب أن تكون 10 أحرف على الأقل',
            'username.unique' => 'اسم المستخدم مستخدم مسبقاً',
            'role.in' => 'الدور المحدد غير مدعوم',
        ]);

        $user = DB::transaction(static function () use ($validated, $request): User {
            $created = User::query()->create([
                'name' => trim($validated['name']),
                'username' => trim($validated['username']),
                'password' => Hash::make($validated['password']),
                'role' => $validated['role'],
                'is_active' => true,
            ]);

            AuditLogger::log(
                action: 'user.created',
                entityType: 'user',
                entityId: $created->id,
                userId: (int) $request->user()?->id,
                after: ['username' => $created->username, 'role' => $created->role],
            );

            return $created;
        });

        return ApiResponse::created((new UserResource($user))->resolve(), 'تم إنشاء المستخدم بنجاح');
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $validated = $request->validate([
            'role' => ['nullable', 'string', Rule::in(['owner', 'operator'])],
            'is_active' => ['nullable', 'boolean'],
            'password' => ['nullable', 'string', 'min:10', 'max:128'],
        ], [
            'password.min' => 'كلمة المرور يجب أن تكون 10 أحرف على الأقل',
        ]);

        $updated = DB::transaction(static function () use ($validated, $user, $request): User {
            // Lock ALL active owners in deterministic order so two concurrent requests cannot remove the last owners!
            $owners = User::query()
                ->where('role', 'owner')
                ->where('is_active', true)
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            $locked = User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail();
            $nextRole = (isset($validated['role']) && $validated['role'] !== null) ? $validated['role'] : $locked->role;
            // Explicitly ignore null is_active so callers omitting/nulling it NEVER deactivate a user!
            $nextActive = array_key_exists('is_active', $validated) && $validated['is_active'] !== null
                ? (bool) $validated['is_active']
                : (bool) $locked->is_active;

            if ($locked->role === 'owner' && ($nextRole !== 'owner' || ! $nextActive)) {
                $otherOwners = $owners->filter(static fn (User $o): bool => $o->id !== $locked->id)->count();
                if ($otherOwners === 0) {
                    throw ValidationException::withMessages([
                        'user' => ['لا يمكن إيقاف أو تخفيض صلاحية آخر حساب مالك نشط للمصنع'],
                    ]);
                }
            }

            $before = ['role' => $locked->role, 'is_active' => $locked->is_active];
            $updatePayload = ['role' => $nextRole, 'is_active' => $nextActive];
            $resetPassword = isset($validated['password']) && is_string($validated['password']) && $validated['password'] !== '';
            if ($resetPassword) {
                $updatePayload['password'] = Hash::make($validated['password']);
            }
            $locked->update($updatePayload);
            if (! $nextActive || $resetPassword) {
                $locked->tokens()->delete();
            }

            AuditLogger::log(
                action: $resetPassword ? 'user.password_reset' : 'user.updated',
                entityType: 'user',
                entityId: $locked->id,
                userId: (int) $request->user()?->id,
                before: $before,
                after: [
                    'role' => $locked->role,
                    'is_active' => $locked->is_active,
                    'password_reset' => $resetPassword,
                ],
            );

            return $locked->refresh();
        });

        return ApiResponse::success((new UserResource($updated))->resolve(), 'تم تحديث بيانات المستخدم بنجاح');
    }
}
