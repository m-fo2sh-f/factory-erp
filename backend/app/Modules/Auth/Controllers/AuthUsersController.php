<?php

declare(strict_types=1);

namespace App\Modules\Auth\Controllers;

use App\Modules\Auth\Models\User;
use App\Modules\Auth\Resources\UserResource;
use App\Support\Audit\AuditLogger;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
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

        $user = User::query()->create([
            'name' => trim($validated['name']),
            'username' => trim($validated['username']),
            'password' => Hash::make($validated['password']),
            'role' => $validated['role'],
            'is_active' => true,
        ]);

        AuditLogger::log(
            action: 'user.created',
            entityType: 'user',
            entityId: $user->id,
            userId: (int) $request->user()?->id,
            after: ['username' => $user->username, 'role' => $user->role],
        );

        return ApiResponse::created((new UserResource($user))->resolve(), 'تم إنشاء المستخدم بنجاح');
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $validated = $request->validate([
            'role' => ['nullable', 'string', Rule::in(['owner', 'operator'])],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $nextRole = $validated['role'] ?? $user->role;
        $nextActive = array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : (bool) $user->is_active;

        // Prevent locking out the factory by removing/deactivating the last active owner
        if ($user->role === 'owner' && ($nextRole !== 'owner' || ! $nextActive)) {
            $otherOwners = User::query()
                ->where('role', 'owner')
                ->where('is_active', true)
                ->where('id', '!=', $user->id)
                ->count();
            if ($otherOwners === 0) {
                throw ValidationException::withMessages([
                    'user' => ['لا يمكن إيقاف أو تخفيض صلاحية آخر حساب مالك نشط للمصنع'],
                ]);
            }
        }

        $before = ['role' => $user->role, 'is_active' => $user->is_active];
        $user->update(['role' => $nextRole, 'is_active' => $nextActive]);
        if (! $nextActive) {
            $user->tokens()->delete();
        }

        AuditLogger::log(
            action: 'user.updated',
            entityType: 'user',
            entityId: $user->id,
            userId: (int) $request->user()?->id,
            before: $before,
            after: ['role' => $user->role, 'is_active' => $user->is_active],
        );

        return ApiResponse::success((new UserResource($user->refresh()))->resolve(), 'تم تحديث بيانات المستخدم بنجاح');
    }
}
