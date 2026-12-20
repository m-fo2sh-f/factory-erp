<?php

declare(strict_types=1);

namespace App\Modules\Payments\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class StorePaymentRequest extends FormRequest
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
            'kind' => ['nullable', 'string', Rule::in(['payment', 'discount'])],
            'method' => ['required', 'string', Rule::in(['cash', 'bank', 'instapay', 'cheque', 'discount'])],
            'amount' => ['required', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'cheque_number' => ['nullable', 'string', 'max:80'],
            'due_date' => ['nullable', 'date_format:Y-m-d'],
            'payment_date' => ['required', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'party_id.required' => 'يرجى اختيار التاجر أو المورد',
            'method.required' => 'يرجى اختيار طريقة الدفع',
            'method.in' => 'طريقة الدفع غير صحيحة',
            'amount.required' => 'يرجى إدخال المبلغ',
            'amount.string' => 'المبلغ يجب أن يُرسل كنص رقمي دقيق',
            'amount.regex' => 'صيغة المبلغ غير صحيحة',
            'due_date.date_format' => 'صيغة تاريخ الاستحقاق غير صحيحة',
            'payment_date.required' => 'يرجى تحديد تاريخ الدفعة',
            'payment_date.date_format' => 'صيغة تاريخ الدفعة غير صحيحة',
        ];
    }
}
