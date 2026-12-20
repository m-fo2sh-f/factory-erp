<?php

declare(strict_types=1);

namespace App\Modules\Parties\Resources;

use App\Modules\Parties\Models\Party;
use App\Support\Math\DecimalMath;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Party
 */
final class PartyResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'phone' => $this->phone,
            'address' => $this->address,
            'type' => $this->type,
            'supplier_category' => $this->supplier_category,
            'opening_balance' => DecimalMath::money((string) $this->opening_balance),
            'current_balance' => DecimalMath::money((string) $this->current_balance),
            'notes' => $this->notes,
            'is_active' => $this->is_active,
        ];
    }
}
