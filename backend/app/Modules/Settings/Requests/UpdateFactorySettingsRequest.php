<?php

declare(strict_types=1);

namespace App\Modules\Settings\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class UpdateFactorySettingsRequest extends FormRequest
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
            'factory_name' => ['required', 'string', 'max:150'],
            'subtitle' => ['nullable', 'string', 'max:150'],
            'management_line' => ['nullable', 'string', 'max:150'],
            'phones' => ['nullable', 'string', 'max:500'],
            'address' => ['nullable', 'string', 'max:255'],
            'invoice_footer_notes' => ['nullable', 'string', 'max:1000'],
            'period_closed_through' => ['nullable', 'date_format:Y-m-d'],
            'reopen_reason' => ['nullable', 'string', 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'factory_name.required' => 'يرجى إدخال اسم المصنع',
            'factory_name.string' => 'اسم المصنع يجب أن يكون نصاً صحيحاً',
            'factory_name.max' => 'اسم المصنع يجب ألا يتجاوز 150 حرفاً',
            'subtitle.string' => 'الوصف الفرعي يجب أن يكون نصاً صحيحاً',
            'subtitle.max' => 'الوصف الفرعي يجب ألا يتجاوز 150 حرفاً',
            'management_line.string' => 'سطر الإدارة يجب أن يكون نصاً صحيحاً',
            'management_line.max' => 'سطر الإدارة يجب ألا يتجاوز 150 حرفاً',
            'phones.string' => 'أرقام التليفون يجب أن تكون نصاً صحيحاً',
            'phones.max' => 'أرقام التليفون يجب ألا تتجاوز 500 حرف',
            'address.string' => 'العنوان يجب أن يكون نصاً صحيحاً',
            'address.max' => 'العنوان يجب ألا يتجاوز 255 حرفاً',
            'invoice_footer_notes.string' => 'ملاحظات الفاتورة يجب أن تكون نصاً صحيحاً',
            'invoice_footer_notes.max' => 'ملاحظات الفاتورة يجب ألا تتجاوز 1000 حرف',
        ];
    }
}
