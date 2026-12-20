<?php

declare(strict_types=1);

namespace App\Modules\Production\Resources;

use App\Modules\Production\Models\StockAdjustment;
use App\Support\Math\DecimalMath;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin StockAdjustment
 */
final class StockAdjustmentResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'adjustment_number' => $this->adjustment_number,
            'item_id' => $this->item_id,
            'item_name' => $this->whenLoaded('item', fn (): string => $this->item->name),
            'item_unit' => $this->whenLoaded('item', fn (): string => $this->item->unit),
            'stock_bucket' => $this->stock_bucket,
            'adjustment_type' => $this->adjustment_type,
            'system_qty_before' => DecimalMath::qty((string) $this->system_qty_before),
            'actual_qty_after' => DecimalMath::qty((string) $this->actual_qty_after),
            'diff_qty' => DecimalMath::qty((string) $this->diff_qty),
            'unit_cost' => DecimalMath::cost((string) $this->unit_cost),
            'total_cost' => DecimalMath::money((string) $this->total_cost),
            'party_id' => $this->party_id,
            'supplier_name' => $this->whenLoaded('supplier', fn (): ?string => $this->supplier?->name),
            'adjustment_date' => $this->adjustment_date->format('Y-m-d'),
            'status' => $this->status,
            'notes' => $this->notes,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
