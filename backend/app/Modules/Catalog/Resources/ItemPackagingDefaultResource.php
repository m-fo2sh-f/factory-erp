<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Resources;

use App\Modules\Catalog\Models\ItemPackagingDefault;
use App\Support\Math\DecimalMath;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin ItemPackagingDefault
 */
final class ItemPackagingDefaultResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'supply_item_id' => $this->supply_item_id,
            'supply_item_name' => $this->supplyItem?->name,
            'supply_item_unit' => $this->supplyItem?->unit,
            'qty_per_piece' => DecimalMath::qty((string) $this->qty_per_piece),
        ];
    }
}
