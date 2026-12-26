<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Requests;

use App\Support\Http\QueryBooleanNormalizer;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class ListItemsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $normalized = QueryBooleanNormalizer::normalize($this->all(), ['low_stock', 'active_only']);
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
            'type' => ['nullable', 'string', Rule::in(['fabric', 'supply', 'finished'])],
            'exclude_type' => ['nullable', 'string', Rule::in(['fabric', 'supply', 'finished'])],
            'search' => ['nullable', 'string', 'max:150'],
            'low_stock' => ['nullable', 'boolean'],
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
            'type.string' => 'نوع الصنف غير صحيح',
            'type.in' => 'نوع الصنف غير صحيح',
            'exclude_type.in' => 'نوع الصنف المستبعد غير صحيح',
            'search.string' => 'نص البحث يجب أن يكون نصاً صحيحاً',
            'search.max' => 'نص البحث طويل جداً',
            'low_stock.boolean' => 'قيمة تصفية النواقص غير صالحة',
            'active_only.boolean' => 'قيمة تصفية الأصناف النشطة غير صالحة',
            'per_page.integer' => 'عدد العناصر في الصفحة غير صحيح',
            'per_page.min' => 'عدد العناصر في الصفحة يجب أن يكون 1 على الأقل',
            'per_page.max' => 'عدد العناصر في الصفحة لا يمكن أن يزيد عن 100',
            'page.integer' => 'رقم الصفحة غير صحيح',
            'page.min' => 'رقم الصفحة يجب أن يكون 1 على الأقل',
        ];
    }
}
