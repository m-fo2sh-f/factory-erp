<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Resources;

use App\Modules\Inventory\Models\StockMovement;
use App\Support\Math\DecimalMath;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin StockMovement
 */
final class StockMovementResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'item_id' => $this->item_id,
            'stock_lot_id' => $this->stock_lot_id,
            'stock_bucket' => $this->stock_bucket,
            'direction' => $this->direction,
            'quantity' => DecimalMath::qty((string) $this->quantity),
            'unit_cost' => DecimalMath::cost((string) $this->unit_cost),
            'stock_after' => DecimalMath::qty((string) $this->stock_after),
            'reference_type' => $this->reference_type,
            'reference_id' => $this->reference_id,
            'notes' => $this->notes,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
