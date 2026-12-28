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
            'management_line' => $this->management_line,
            'phones' => $this->phones,
            'address' => $this->address,
            'invoice_footer_notes' => $this->invoice_footer_notes,
            'period_closed_through' => $this->period_closed_through?->format('Y-m-d'),
            'app_version' => trim((string) @file_get_contents(base_path('../VERSION'))) ?: '1.1.0',
        ];
    }
}
