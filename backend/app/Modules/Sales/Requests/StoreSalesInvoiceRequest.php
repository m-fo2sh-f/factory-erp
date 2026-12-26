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
            'cheque_amount' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'cheque_number' => ['nullable', 'string', 'max:80'],
            'cheque_due_date' => ['nullable', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.item_id' => ['required', 'integer', 'min:1'],
            'items.*.stock_bucket' => ['nullable', 'string', Rule::in(['normal', 'damaged'])],
            'items.*.quantity' => ['required', 'string', 'regex:/^\d{1,9}(\.\d{1,3})?$/'],
            'items.*.total_pieces' => ['nullable', 'integer', 'min:1', 'max:1000000'],
            'items.*.price_mode' => ['nullable', 'string', Rule::in(['piece', 'dozen'])],
            'items.*.unit_price' => ['required', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'items.*.override_reason' => ['nullable', 'string', 'max:255'],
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
            'cheque_amount.string' => 'قيمة الشيك الآجل يجب أن تُرسل كنص رقمي دقيق',
            'cheque_amount.regex' => 'قيمة الشيك الآجل غير صالحة',
            'cheque_number.max' => 'رقم الشيك طويل جداً',
            'cheque_due_date.date_format' => 'صيغة تاريخ استحقاق الشيك غير صحيحة',
            'items.required' => 'يجب إضافة صنف واحد على الأقل للفاتورة',
            'items.min' => 'يجب إضافة صنف واحد على الأقل للفاتورة',
            'items.*.item_id.required' => 'يرجى اختيار الموديل في كل سطر',
            'items.*.stock_bucket.in' => 'نوع البضاعة غير صحيح (سليم / فرز تاني)',
            'items.*.quantity.required' => 'يرجى إدخال الكمية في كل سطر',
            'items.*.quantity.string' => 'الكمية يجب أن تُرسل كنص رقمي دقيق',
            'items.*.quantity.regex' => 'الكمية غير صالحة (حد أقصى 3 أرقام عشرية)',
            'items.*.total_pieces.integer' => 'عدد القطع يجب أن يكون رقماً صحيحاً',
            'items.*.total_pieces.min' => 'عدد القطع يجب أن يكون قطعة واحدة على الأقل',
            'items.*.price_mode.in' => 'طريقة التسعير غير صحيحة (قطعة / دستة)',
            'items.*.unit_price.required' => 'يرجى إدخال سعر البيع في كل سطر',
            'items.*.unit_price.string' => 'سعر البيع يجب أن يُرسل كنص رقمي دقيق',
            'items.*.unit_price.regex' => 'سعر البيع غير صالح',
        ];
    }
}
