<?php

declare(strict_types=1);

namespace App\Modules\Production\Resources;

use App\Modules\Production\Models\ProductionBatch;
use App\Modules\Production\Models\ProductionMaterial;
use App\Support\Math\DecimalMath;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin ProductionBatch
 */
final class ProductionBatchResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'batch_code' => $this->batch_code,
            'finished_item_id' => $this->finished_item_id,
            'finished_item_name' => $this->whenLoaded('finishedItem', fn (): string => $this->finishedItem->name),
            'finished_item_unit' => $this->whenLoaded('finishedItem', fn (): string => $this->finishedItem->unit),
            'produced_quantity' => DecimalMath::qty((string) $this->produced_quantity),
            'waste_kg' => DecimalMath::qty((string) $this->waste_kg),
            'total_material_cost' => DecimalMath::money((string) $this->total_material_cost),
            'unit_cost' => DecimalMath::cost((string) $this->unit_cost),
            'batch_date' => $this->batch_date->format('Y-m-d'),
            'status' => $this->status,
            'notes' => $this->notes,
            'materials' => $this->whenLoaded('materials', fn () => $this->materials->map(
                static fn (ProductionMaterial $m): array => [
                    'id' => $m->id,
                    'item_id' => $m->item_id,
                    'item_name' => $m->relationLoaded('item') ? $m->item->name : null,
                    'item_unit' => $m->relationLoaded('item') ? $m->item->unit : null,
                    'quantity_used' => DecimalMath::qty((string) $m->quantity_used),
                    'total_cost' => DecimalMath::money((string) $m->total_cost),
                    'preferred_lot_id' => $m->preferred_lot_id,
                ],
            )->values()),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
