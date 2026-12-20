<?php

declare(strict_types=1);

namespace App\Modules\Returns\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class StoreReturnRequest extends FormRequest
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
            'type' => ['required', 'string', Rule::in(['sales_return', 'purchase_return'])],
            'party_id' => ['required', 'integer', 'min:1'],
            'original_invoice_id' => ['nullable', 'integer', 'min:1'],
            'return_date' => ['required', 'date_format:Y-m-d'],
            'refunded_amount' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.item_id' => ['required', 'integer', 'min:1'],
            'items.*.quantity' => ['required', 'string', 'regex:/^\d{1,9}(\.\d{1,3})?$/'],
            'items.*.unit_price' => ['required', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'items.*.condition' => ['nullable', 'string', Rule::in(['good', 'damaged'])],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'type.required' => 'يرجى تحديد نوع المرتجع',
            'party_id.required' => 'يرجى اختيار التاجر أو المورد',
            'return_date.required' => 'يرجى تحديد تاريخ المرتجع',
            'refunded_amount.string' => 'المبلغ المردود يجب أن يُرسل كنص رقمي دقيق',
            'items.required' => 'يجب إضافة صنف واحد على الأقل للمرتجع',
            'items.*.quantity.string' => 'الكمية يجب أن تُرسل كنص رقمي دقيق',
            'items.*.unit_price.string' => 'السعر يجب أن يُرسل كنص رقمي دقيق',
        ];
    }
}
