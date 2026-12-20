<?php

declare(strict_types=1);

namespace App\Modules\Production\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class StoreStockAdjustmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'item_id' => ['required', 'integer', 'min:1'],
            'adjustment_type' => ['required', 'string', Rule::in(['count_correction', 'opening_stock', 'repair_to_normal', 'damaged_writeoff'])],
            'quantity' => ['required', 'string', 'regex:/^\d{1,9}(\.\d{1,3})?$/'],
            'unit_cost' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,4})?$/'],
            'party_id' => ['nullable', 'integer', 'min:1'],
            'adjustment_date' => ['required', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'item_id.required' => 'يرجى اختيار الصنف',
            'adjustment_type.required' => 'يرجى اختيار نوع التسوية',
            'adjustment_type.in' => 'نوع التسوية غير صحيح',
            'quantity.required' => 'يرجى إدخال الكمية الفعلية أو المطلوبة',
            'quantity.string' => 'الكمية يجب أن تُرسل كنص رقمي دقيق',
            'quantity.regex' => 'الكمية غير صالحة (حد أقصى 3 أرقام عشرية)',
            'unit_cost.string' => 'تكلفة الوحدة يجب أن تُرسل كنص رقمي دقيق',
            'unit_cost.regex' => 'تكلفة الوحدة غير صالحة (حد أقصى 4 أرقام عشرية)',
            'adjustment_date.required' => 'يرجى تحديد تاريخ التسوية',
            'adjustment_date.date_format' => 'صيغة تاريخ التسوية غير صحيحة',
        ];
    }
}
