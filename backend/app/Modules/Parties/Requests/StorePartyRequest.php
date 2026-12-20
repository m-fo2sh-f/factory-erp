<?php

declare(strict_types=1);

namespace App\Modules\Parties\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class StorePartyRequest extends FormRequest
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
        return PartyValidation::rules(requireType: true);
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return PartyValidation::messages();
    }
}
