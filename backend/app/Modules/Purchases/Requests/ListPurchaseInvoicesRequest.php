<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class ListPurchaseInvoicesRequest extends FormRequest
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
            'party_id' => ['nullable', 'integer', 'min:1'],
            'status' => ['nullable', 'string', Rule::in(['posted', 'cancelled'])],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
            'search' => ['nullable', 'string', 'max:150'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'party_id.integer' => 'معرف المورد غير صحيح',
            'party_id.min' => 'معرف المورد غير صحيح',
            'status.string' => 'حالة الفاتورة غير صحيحة',
            'status.in' => 'حالة الفاتورة غير صحيحة',
            'from.date_format' => 'تاريخ البداية غير صحيح',
            'to.date_format' => 'تاريخ النهاية غير صحيح',
            'search.string' => 'نص البحث يجب أن يكون نصاً صحيحاً',
            'search.max' => 'نص البحث طويل جداً',
            'per_page.integer' => 'عدد العناصر في الصفحة غير صحيح',
            'per_page.min' => 'عدد العناصر في الصفحة يجب أن يكون 1 على الأقل',
            'per_page.max' => 'عدد العناصر في الصفحة لا يمكن أن يزيد عن 100',
            'page.integer' => 'رقم الصفحة غير صحيح',
            'page.min' => 'رقم الصفحة يجب أن يكون 1 على الأقل',
        ];
    }
}
