<?php

declare(strict_types=1);

namespace App\Modules\Parties\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class LastPartyPriceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, string>>
     */
    public function rules(): array
    {
        return [
            'item_id' => ['required', 'integer', 'exists:items,id'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'item_id.required' => 'يرجى تحديد الصنف المطلوب',
            'item_id.integer' => 'معرف الصنف غير صحيح',
            'item_id.exists' => 'الصنف المختار غير موجود',
        ];
    }
}
