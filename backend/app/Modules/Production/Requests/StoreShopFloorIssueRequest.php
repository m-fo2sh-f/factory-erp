<?php

declare(strict_types=1);

namespace App\Modules\Production\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class StoreShopFloorIssueRequest extends FormRequest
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
            'issue_date' => ['required', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.item_id' => ['required', 'integer', 'min:1'],
            'items.*.quantity' => ['required', 'string', 'regex:/^\d{1,9}(\.\d{1,3})?$/'],
            'items.*.preferred_lot_id' => ['nullable', 'integer', 'min:1'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'issue_date.required' => 'يرجى تحديد تاريخ الصرف',
            'issue_date.date_format' => 'صيغة تاريخ الصرف غير صحيحة',
            'items.required' => 'يجب إضافة صنف واحد على الأقل لإذن الصرف',
            'items.min' => 'يجب إضافة صنف واحد على الأقل لإذن الصرف',
            'items.*.item_id.required' => 'يرجى اختيار الصنف في كل سطر',
            'items.*.quantity.required' => 'يرجى إدخال الكمية المصروفة في كل سطر',
            'items.*.quantity.string' => 'الكمية المصروفة يجب أن تُرسل كنص رقمي دقيق',
            'items.*.quantity.regex' => 'الكمية المصروفة غير صالحة (حد أقصى 3 أرقام عشرية)',
        ];
    }
}
