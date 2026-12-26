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
            'is_legacy' => ['nullable', 'boolean'],
            'legacy_reason' => ['nullable', 'string', 'max:255'],
            'return_date' => ['required', 'date_format:Y-m-d'],
            'refunded_amount' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.item_id' => ['required', 'integer', 'min:1'],
            'items.*.sales_invoice_item_id' => ['nullable', 'integer', 'min:1'],
            'items.*.purchase_invoice_item_id' => ['nullable', 'integer', 'min:1'],
            'items.*.original_lot_id' => ['nullable', 'integer', 'min:1'],
            'items.*.quantity' => ['required', 'string', 'regex:/^\d{1,9}(\.\d{1,3})?$/'],
            'items.*.unit_price' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'items.*.legacy_unit_cost' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,4})?$/'],
            'items.*.override_reason' => ['nullable', 'string', 'max:255'],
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
            'type.in' => 'نوع المرتجع غير صحيح',
            'party_id.required' => 'يرجى اختيار التاجر أو المورد',
            'party_id.integer' => 'معرف التاجر أو المورد غير صحيح',
            'original_invoice_id.integer' => 'رقم الفاتورة الأصلية غير صحيح',
            'legacy_reason.max' => 'سبب المرتجع التاريخي طويل جداً',
            'return_date.required' => 'يرجى تحديد تاريخ المرتجع',
            'return_date.date_format' => 'صيغة تاريخ المرتجع غير صحيحة',
            'refunded_amount.string' => 'المبلغ المردود يجب أن يُرسل كنص رقمي دقيق',
            'refunded_amount.regex' => 'صيغة المبلغ المردود غير صحيحة',
            'notes.max' => 'الملاحظات يجب ألا تتجاوز 1000 حرف',
            'items.required' => 'يجب إضافة صنف واحد على الأقل للمرتجع',
            'items.min' => 'يجب إضافة صنف واحد على الأقل للمرتجع',
            'items.*.item_id.required' => 'يرجى اختيار الصنف في كل سطر',
            'items.*.quantity.required' => 'يرجى إدخال الكمية في كل سطر',
            'items.*.quantity.string' => 'الكمية يجب أن تُرسل كنص رقمي دقيق',
            'items.*.quantity.regex' => 'صيغة الكمية غير صحيحة (حد أقصى 3 أرقام عشرية)',
            'items.*.unit_price.string' => 'السعر يجب أن يُرسل كنص رقمي دقيق',
            'items.*.unit_price.regex' => 'صيغة السعر غير صحيحة',
            'items.*.legacy_unit_cost.string' => 'تكلفة الوحدة التاريخية يجب أن تُرسل كنص رقمي دقيق',
            'items.*.legacy_unit_cost.regex' => 'صيغة تكلفة الوحدة التاريخية غير صحيحة',
            'items.*.condition.in' => 'حالة الصنف المرتجع غير صحيحة',
        ];
    }
}
