<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Resources;

use App\Modules\Catalog\Models\Item;
use App\Support\Math\DecimalMath;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Item
 */
final class ItemResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $currentStock = DecimalMath::qty((string) $this->current_stock);
        $minStock = DecimalMath::qty((string) $this->min_stock);

        return [
            'id' => $this->id,
            'code' => $this->code,
            'name' => $this->name,
            'type' => $this->type,
            'unit' => $this->unit,
            'pieces_per_unit' => $this->pieces_per_unit,
            'description' => $this->description,
            'current_stock' => $currentStock,
            'damaged_stock' => DecimalMath::qty((string) $this->damaged_stock),
            'min_stock' => $minStock,
            'is_low_stock' => $this->is_active && DecimalMath::isPositive($minStock) && DecimalMath::lte($currentStock, $minStock),
            'default_cost_price' => DecimalMath::money((string) $this->default_cost_price),
            'weighted_avg_cost' => $this->getAttribute('weighted_avg_cost'),
            'latest_lot_cost' => $this->getAttribute('latest_lot_cost'),
            'default_sale_price' => $this->default_sale_price !== null
                ? DecimalMath::money((string) $this->default_sale_price)
                : null,
            'is_active' => $this->is_active,
            'packaging_defaults' => $this->whenLoaded(
                'packagingDefaults',
                fn () => ItemPackagingDefaultResource::collection($this->packagingDefaults),
            ),
        ];
    }
}
