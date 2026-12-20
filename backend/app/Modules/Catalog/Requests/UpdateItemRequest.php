<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Requests;

use App\Modules\Catalog\Models\Item;
use Illuminate\Foundation\Http\FormRequest;

final class UpdateItemRequest extends FormRequest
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
        /** @var Item|null $item */
        $item = $this->route('item');

        return ItemValidation::rules($item?->id);
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return ItemValidation::messages();
    }
}
