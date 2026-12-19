<?php

declare(strict_types=1);

namespace App\Modules\Auth\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class LoginRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, string>>
     */
    public function rules(): array
    {
        return [
            'username' => ['required', 'string', 'max:60'],
            'password' => ['required', 'string', 'max:100'],
            'device_name' => ['nullable', 'string', 'max:100'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'username.required' => 'يرجى إدخال اسم المستخدم',
            'username.string' => 'اسم المستخدم يجب أن يكون نصاً صحيحاً',
            'username.max' => 'اسم المستخدم يجب ألا يتجاوز 60 حرفاً',
            'password.required' => 'يرجى إدخال كلمة المرور',
            'password.string' => 'كلمة المرور يجب أن تكون نصاً صحيحاً',
            'password.max' => 'كلمة المرور طويلة جداً',
            'device_name.string' => 'اسم الجهاز يجب أن يكون نصاً صحيحاً',
            'device_name.max' => 'اسم الجهاز يجب ألا يتجاوز 100 حرف',
        ];
    }
}
