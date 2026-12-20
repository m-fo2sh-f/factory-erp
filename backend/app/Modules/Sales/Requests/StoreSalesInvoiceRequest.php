<?php

declare(strict_types=1);

namespace App\Modules\Sales\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class StoreSalesInvoiceRequest extends FormRequest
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
            'party_id' => ['required', 'integer', 'min:1'],
            'invoice_date' => ['required', 'date_format:Y-m-d'],
            'packages_count' => ['nullable', 'integer', 'min:1', 'max:10000'],
            'discount' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'paid_amount' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'payment_method' => ['nullable', 'string', Rule::in(['cash', 'bank', 'instapay'])],
            'notes' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.item_id' => ['required', 'integer', 'min:1'],
            'items.*.stock_bucket' => ['nullable', 'string', Rule::in(['normal', 'damaged'])],
            'items.*.quantity' => ['required', 'string', 'regex:/^\d{1,9}(\.\d{1,3})?$/'],
            'items.*.unit_price' => ['required', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'party_id.required' => 'يرجى اختيار التاجر',
            'invoice_date.required' => 'يرجى تحديد تاريخ الفاتورة',
            'invoice_date.date_format' => 'صيغة تاريخ الفاتورة غير صحيحة',
            'packages_count.integer' => 'عدد الطرود يجب أن يكون رقماً صحيحاً',
            'packages_count.min' => 'عدد الطرود يجب أن يكون 1 على الأقل',
            'discount.string' => 'قيمة الخصم يجب أن تُرسل كنص رقمي دقيق',
            'discount.regex' => 'قيمة الخصم غير صالحة',
            'paid_amount.string' => 'المبلغ المدفوع يجب أن يُرسل كنص رقمي دقيق',
            'paid_amount.regex' => 'المبلغ المدفوع غير صالح',
            'payment_method.in' => 'طريقة الدفع الفوري غير مدعومة (نقدي / تحويل بنكي / إنستاباي)',
            'items.required' => 'يجب إضافة صنف واحد على الأقل للفاتورة',
            'items.min' => 'يجب إضافة صنف واحد على الأقل للفاتورة',
            'items.*.item_id.required' => 'يرجى اختيار الموديل في كل سطر',
            'items.*.stock_bucket.in' => 'نوع البضاعة غير صحيح (سليم / فرز تاني)',
            'items.*.quantity.required' => 'يرجى إدخال الكمية في كل سطر',
            'items.*.quantity.string' => 'الكمية يجب أن تُرسل كنص رقمي دقيق',
            'items.*.quantity.regex' => 'الكمية غير صالحة (حد أقصى 3 أرقام عشرية)',
            'items.*.unit_price.required' => 'يرجى إدخال سعر البيع في كل سطر',
            'items.*.unit_price.string' => 'سعر البيع يجب أن يُرسل كنص رقمي دقيق',
            'items.*.unit_price.regex' => 'سعر البيع غير صالح',
        ];
    }
}
