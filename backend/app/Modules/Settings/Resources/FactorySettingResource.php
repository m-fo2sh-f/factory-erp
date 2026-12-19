<?php

declare(strict_types=1);

namespace App\Modules\Settings\Resources;

use App\Modules\Settings\Models\FactorySetting;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin FactorySetting
 */
final class FactorySettingResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'factory_name' => $this->factory_name,
            'subtitle' => $this->subtitle,
            'phones' => $this->phones,
            'address' => $this->address,
            'invoice_footer_notes' => $this->invoice_footer_notes,
        ];
    }
}
