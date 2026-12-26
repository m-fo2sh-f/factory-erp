<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class StorePurchaseInvoiceRequest extends FormRequest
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
            'supplier_invoice_ref' => ['nullable', 'string', 'max:80'],
            'invoice_date' => ['required', 'date_format:Y-m-d'],
            'discount' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'paid_amount' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'payment_method' => ['nullable', 'string', Rule::in(['cash', 'bank', 'instapay'])],
            'cheque_amount' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'cheque_number' => ['nullable', 'string', 'max:80'],
            'cheque_due_date' => ['nullable', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.item_id' => ['required', 'integer', 'min:1'],
            'items.*.rolls_count' => ['nullable', 'integer', 'min:1', 'max:10000'],
            'items.*.gross_quantity' => ['required', 'string', 'regex:/^\d{1,9}(\.\d{1,3})?$/'],
            'items.*.tare_weight' => ['nullable', 'string', 'regex:/^\d{1,9}(\.\d{1,3})?$/'],
            'items.*.unit_price' => ['required', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'items.*.subtotal' => ['nullable', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'items.*.override_reason' => ['nullable', 'string', 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'party_id.required' => 'يرجى اختيار المورد',
            'party_id.integer' => 'معرف المورد غير صحيح',
            'party_id.min' => 'معرف المورد غير صحيح',
            'supplier_invoice_ref.string' => 'رقم فاتورة المورد يجب أن يكون نصاً',
            'supplier_invoice_ref.max' => 'رقم فاتورة المورد طويل جداً',
            'invoice_date.required' => 'يرجى تحديد تاريخ الفاتورة',
            'invoice_date.date_format' => 'صيغة تاريخ الفاتورة غير صحيحة',
            'discount.string' => 'قيمة الخصم يجب أن تُرسل كنص رقمي دقيق',
            'discount.regex' => 'قيمة الخصم غير صالحة (مثال: 100.00)',
            'paid_amount.string' => 'المبلغ المدفوع يجب أن يُرسل كنص رقمي دقيق',
            'paid_amount.regex' => 'المبلغ المدفوع غير صالح (مثال: 5000.00)',
            'payment_method.string' => 'طريقة الدفع الفوري غير مدعومة',
            'payment_method.in' => 'طريقة الدفع الفوري غير مدعومة (نقدي / تحويل بنكي / إنستاباي)',
            'cheque_amount.string' => 'قيمة الشيك الآجل يجب أن تُرسل كنص رقمي دقيق',
            'cheque_amount.regex' => 'قيمة الشيك الآجل غير صالحة',
            'cheque_number.max' => 'رقم الشيك طويل جداً',
            'cheque_due_date.date_format' => 'صيغة تاريخ استحقاق الشيك غير صحيحة',
            'notes.string' => 'الملاحظات يجب أن تكون نصاً',
            'notes.max' => 'الملاحظات طويلة جداً',
            'items.required' => 'يجب إضافة صنف واحد على الأقل للفاتورة',
            'items.array' => 'صيغة قائمة الأصناف غير صحيحة',
            'items.min' => 'يجب إضافة صنف واحد على الأقل للفاتورة',
            'items.max' => 'الحد الأقصى 100 صنف في الفاتورة الواحدة',
            'items.*.item_id.required' => 'يرجى اختيار الصنف في كل سطر',
            'items.*.item_id.integer' => 'معرف الصنف غير صحيح',
            'items.*.item_id.min' => 'معرف الصنف غير صحيح',
            'items.*.rolls_count.integer' => 'عدد الأتواب يجب أن يكون رقماً صحيحاً',
            'items.*.rolls_count.min' => 'عدد الأتواب يجب أن يكون 1 على الأقل',
            'items.*.rolls_count.max' => 'عدد الأتواب كبير جداً',
            'items.*.gross_quantity.required' => 'يرجى إدخال الوزن أو الكمية القائمة',
            'items.*.gross_quantity.string' => 'الكمية القائمة يجب أن تُرسل كنص رقمي دقيق',
            'items.*.gross_quantity.regex' => 'الكمية القائمة غير صالحة (حد أقصى 3 أرقام عشرية)',
            'items.*.tare_weight.string' => 'وزن الغلاف يجب أن يُرسل كنص رقمي دقيق',
            'items.*.tare_weight.regex' => 'وزن الغلاف غير صالح (حد أقصى 3 أرقام عشرية)',
            'items.*.unit_price.required' => 'يرجى إدخال سعر الوحدة',
            'items.*.unit_price.string' => 'سعر الوحدة يجب أن يُرسل كنص رقمي دقيق',
            'items.*.unit_price.regex' => 'سعر الوحدة غير صالح (حد أقصى خانتين عشريتين)',
            'items.*.subtotal.string' => 'إجمالي السطر يجب أن يُرسل كنص رقمي دقيق',
            'items.*.subtotal.regex' => 'إجمالي السطر غير صالح (حد أقصى خانتين عشريتين)',
        ];
    }
}
