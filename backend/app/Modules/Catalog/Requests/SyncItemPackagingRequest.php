<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class SyncItemPackagingRequest extends FormRequest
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
            'items' => ['present', 'array'],
            'items.*.supply_item_id' => ['required', 'integer', 'distinct', 'exists:items,id'],
            'items.*.qty_per_piece' => ['required', 'string', 'regex:/^\d{1,9}(?:\.\d{1,3})?$/'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'items.present' => 'يرجى إرسال قائمة مستلزمات التغليف',
            'items.array' => 'صيغة قائمة مستلزمات التغليف غير صحيحة',
            'items.*.supply_item_id.required' => 'يرجى اختيار صنف التغليف',
            'items.*.supply_item_id.integer' => 'معرف صنف التغليف غير صحيح',
            'items.*.supply_item_id.distinct' => 'لا يمكن تكرار نفس صنف التغليف مرتين',
            'items.*.supply_item_id.exists' => 'صنف التغليف المختار غير موجود',
            'items.*.qty_per_piece.required' => 'يرجى إدخال الكمية لكل قطعة',
            'items.*.qty_per_piece.string' => 'يجب إرسال الكمية لكل قطعة كنص رقمي دقيق',
            'items.*.qty_per_piece.regex' => 'الكمية لكل قطعة يجب أن تكون رقماً موجباً بحد أقصى 3 أرقام عشرية',
        ];
    }
}
