<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class StoreItemRequest extends FormRequest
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
        return ItemValidation::rules();
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return ItemValidation::messages();
    }
}
