<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Requests;

use Illuminate\Validation\Rule;

final class ItemValidation
{
    /**
     * @return array<string, array<int, mixed>>
     */
    public static function rules(?int $ignoreItemId = null): array
    {
        $codeUnique = Rule::unique('items', 'code');
        if ($ignoreItemId !== null) {
            $codeUnique->ignore($ignoreItemId);
        }

        return [
            'code' => ['nullable', 'string', 'max:50', $codeUnique],
            'name' => ['required', 'string', 'max:150'],
            'type' => ['required', 'string', Rule::in(['fabric', 'supply', 'finished'])],
            'unit' => ['required', 'string', Rule::in(['kg', 'piece', 'dozen', 'pack', 'cone'])],
            'description' => ['nullable', 'string', 'max:1000'],
            'min_stock' => ['nullable', 'string', 'regex:/^\d{1,9}(?:\.\d{1,3})?$/'],
            'default_cost_price' => ['nullable', 'string', 'regex:/^\d{1,10}(?:\.\d{1,2})?$/'],
            'default_sale_price' => ['nullable', 'string', 'regex:/^\d{1,10}(?:\.\d{1,2})?$/'],
            'is_active' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function messages(): array
    {
        return [
            'code.string' => 'كود الصنف يجب أن يكون نصاً صحيحاً',
            'code.max' => 'كود الصنف يجب ألا يتجاوز 50 حرفاً',
            'code.unique' => 'كود الصنف مسجل لصنف آخر بالفعل',
            'name.required' => 'يرجى إدخال اسم الصنف',
            'name.string' => 'اسم الصنف يجب أن يكون نصاً صحيحاً',
            'name.max' => 'اسم الصنف يجب ألا يتجاوز 150 حرفاً',
            'type.required' => 'يرجى تحديد نوع الصنف',
            'type.in' => 'نوع الصنف غير صحيح',
            'unit.required' => 'يرجى تحديد وحدة القياس',
            'unit.in' => 'وحدة القياس غير صحيحة',
            'description.string' => 'الوصف يجب أن يكون نصاً صحيحاً',
            'description.max' => 'الوصف يجب ألا يتجاوز 1000 حرف',
            'min_stock.string' => 'يجب إرسال حد النواقص كنص رقمي دقيق',
            'min_stock.regex' => 'حد النواقص يجب أن يكون رقماً موجباً بحد أقصى 3 أرقام عشرية',
            'default_cost_price.string' => 'يجب إرسال سعر الشراء كنص رقمي دقيق',
            'default_cost_price.regex' => 'السعر الافتراضي للشراء يجب أن يكون رقماً موجباً صحيحاً',
            'default_sale_price.string' => 'يجب إرسال سعر البيع كنص رقمي دقيق',
            'default_sale_price.regex' => 'سعر البيع الافتراضي يجب أن يكون رقماً موجباً صحيحاً',
            'is_active.boolean' => 'حالة التفعيل غير صالحة',
        ];
    }
}
