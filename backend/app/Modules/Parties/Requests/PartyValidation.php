<?php

declare(strict_types=1);

namespace App\Modules\Parties\Requests;

use Illuminate\Validation\Rule;

final class PartyValidation
{
    /**
     * @return array<string, array<int, mixed>>
     */
    public static function rules(bool $requireType): array
    {
        $rules = [
            'name' => ['required', 'string', 'max:150'],
            'phone' => ['nullable', 'string', 'max:50'],
            'address' => ['nullable', 'string', 'max:255'],
            'supplier_category' => ['nullable', 'string', Rule::in(['fabric', 'supplies', 'general'])],
            'opening_balance' => ['nullable', 'string', 'regex:/^-?\d{1,10}(?:\.\d{1,2})?$/'],
            'opening_balance_date' => ['nullable', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['nullable', 'boolean'],
        ];

        if ($requireType) {
            $rules['type'] = ['required', 'string', Rule::in(['supplier', 'trader'])];
        }

        return $rules;
    }

    /**
     * @return array<string, string>
     */
    public static function messages(): array
    {
        return [
            'name.required' => 'يرجى إدخال اسم التاجر أو المورد',
            'name.string' => 'الاسم يجب أن يكون نصاً صحيحاً',
            'name.max' => 'الاسم يجب ألا يتجاوز 150 حرفاً',
            'phone.string' => 'رقم التليفون يجب أن يكون نصاً صحيحاً',
            'phone.max' => 'رقم التليفون يجب ألا يتجاوز 50 حرفاً',
            'address.string' => 'العنوان يجب أن يكون نصاً صحيحاً',
            'address.max' => 'العنوان يجب ألا يتجاوز 255 حرفاً',
            'type.required' => 'يرجى تحديد هل الطرف تاجر أم مورد',
            'type.in' => 'نوع الطرف يجب أن يكون تاجراً أو مورداً',
            'supplier_category.in' => 'تصنيف المورد غير صحيح',
            'opening_balance.string' => 'يجب إرسال رصيد أول المدة كنص رقمي دقيق',
            'opening_balance.regex' => 'رصيد أول المدة يجب أن يكون رقماً صحيحاً بحد أقصى خانتين عشريتين',
            'notes.string' => 'الملاحظات يجب أن تكون نصاً صحيحاً',
            'notes.max' => 'الملاحظات يجب ألا تتجاوز 1000 حرف',
            'is_active.boolean' => 'حالة التفعيل غير صالحة',
        ];
    }
}
