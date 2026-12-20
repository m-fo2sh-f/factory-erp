<?php

declare(strict_types=1);

namespace App\Modules\Parties\Requests;

use App\Support\Http\QueryBooleanNormalizer;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class ListPartiesRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $normalized = QueryBooleanNormalizer::normalize($this->all(), ['active_only']);
        if ($normalized !== []) {
            $this->merge($normalized);
        }
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'type' => ['nullable', 'string', Rule::in(['supplier', 'trader'])],
            'supplier_category' => ['nullable', 'string', Rule::in(['fabric', 'supplies', 'general'])],
            'search' => ['nullable', 'string', 'max:150'],
            'active_only' => ['nullable', 'boolean'],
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
            'type.string' => 'نوع الحساب غير صحيح',
            'type.in' => 'نوع الحساب غير صحيح',
            'supplier_category.string' => 'تصنيف المورد غير صحيح',
            'supplier_category.in' => 'تصنيف المورد غير صحيح',
            'search.string' => 'نص البحث يجب أن يكون نصاً صحيحاً',
            'search.max' => 'نص البحث طويل جداً',
            'active_only.boolean' => 'قيمة تصفية الحسابات النشطة غير صالحة',
            'per_page.integer' => 'عدد العناصر في الصفحة غير صحيح',
            'per_page.min' => 'عدد العناصر في الصفحة يجب أن يكون 1 على الأقل',
            'per_page.max' => 'عدد العناصر في الصفحة لا يمكن أن يزيد عن 100',
            'page.integer' => 'رقم الصفحة غير صحيح',
            'page.min' => 'رقم الصفحة يجب أن يكون 1 على الأقل',
        ];
    }
}
