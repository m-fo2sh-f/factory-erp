<?php

declare(strict_types=1);

namespace App\Modules\Auth\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class UpdatePasswordRequest extends FormRequest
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
            'current_password' => ['required', 'string', 'max:100'],
            'password' => ['required', 'string', 'min:6', 'max:100', 'confirmed'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'current_password.required' => 'يرجى إدخال كلمة المرور الحالية',
            'current_password.string' => 'كلمة المرور الحالية يجب أن تكون نصاً صحيحاً',
            'current_password.max' => 'كلمة المرور الحالية طويلة جداً',
            'password.required' => 'يرجى إدخال كلمة المرور الجديدة',
            'password.string' => 'كلمة المرور الجديدة يجب أن تكون نصاً صحيحاً',
            'password.min' => 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل',
            'password.max' => 'كلمة المرور الجديدة يجب ألا تتجاوز 100 حرف',
            'password.confirmed' => 'تأكيد كلمة المرور الجديدة غير متطابق',
        ];
    }
}
