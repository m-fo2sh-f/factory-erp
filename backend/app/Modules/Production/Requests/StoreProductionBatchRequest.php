<?php

declare(strict_types=1);

namespace App\Modules\Production\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class StoreProductionBatchRequest extends FormRequest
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
            'finished_item_id' => ['required', 'integer', 'min:1'],
            'produced_quantity' => ['required', 'string', 'regex:/^\d{1,9}(\.\d{1,3})?$/'],
            'waste_kg' => ['nullable', 'string', 'regex:/^\d{1,9}(\.\d{1,3})?$/'],
            'batch_date' => ['required', 'date_format:Y-m-d'],
            'skip_packaging_reason' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'materials' => ['required', 'array', 'min:1', 'max:100'],
            'materials.*.item_id' => ['required', 'integer', 'min:1'],
            'materials.*.quantity_used' => ['required', 'string', 'regex:/^\d{1,9}(\.\d{1,3})?$/'],
            'materials.*.preferred_lot_id' => ['nullable', 'integer', 'min:1'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'finished_item_id.required' => 'يرجى اختيار الموديل التام',
            'produced_quantity.required' => 'يرجى إدخال الكمية المنتجة',
            'produced_quantity.string' => 'الكمية المنتجة يجب أن تُرسل كنص رقمي دقيق',
            'produced_quantity.regex' => 'الكمية المنتجة غير صالحة (حد أقصى 3 أرقام عشرية)',
            'waste_kg.string' => 'كمية الهالك يجب أن تُرسل كنص رقمي دقيق',
            'waste_kg.regex' => 'كمية الهالك غير صالحة (حد أقصى 3 أرقام عشرية)',
            'batch_date.required' => 'يرجى تحديد تاريخ الشيفت',
            'batch_date.date_format' => 'صيغة تاريخ الشيفت غير صحيحة',
            'materials.required' => 'يجب تحديد خامة أو مستلزم واحد على الأقل للتقفيل',
            'materials.min' => 'يجب تحديد خامة أو مستلزم واحد على الأقل للتقفيل',
            'materials.*.item_id.required' => 'يرجى اختيار الصنف المسحوب في كل سطر',
            'materials.*.quantity_used.required' => 'يرجى إدخال الكمية المسحوبة في كل سطر',
            'materials.*.quantity_used.string' => 'الكمية المسحوبة يجب أن تُرسل كنص رقمي دقيق',
            'materials.*.quantity_used.regex' => 'الكمية المسحوبة غير صالحة (حد أقصى 3 أرقام عشرية)',
        ];
    }
}
