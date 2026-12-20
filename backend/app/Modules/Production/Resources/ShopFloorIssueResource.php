<?php

declare(strict_types=1);

namespace App\Modules\Production\Resources;

use App\Modules\Production\Models\ShopFloorIssue;
use App\Modules\Production\Models\ShopFloorIssueItem;
use App\Support\Math\DecimalMath;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin ShopFloorIssue
 */
final class ShopFloorIssueResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'issue_number' => $this->issue_number,
            'issue_date' => $this->issue_date->format('Y-m-d'),
            'status' => $this->status,
            'notes' => $this->notes,
            'items' => $this->whenLoaded('items', fn () => $this->items->map(
                static fn (ShopFloorIssueItem $line): array => [
                    'id' => $line->id,
                    'item_id' => $line->item_id,
                    'item_name' => $line->relationLoaded('item') ? $line->item->name : null,
                    'item_unit' => $line->relationLoaded('item') ? $line->item->unit : null,
                    'quantity' => DecimalMath::qty((string) $line->quantity),
                    'total_cost' => DecimalMath::money((string) $line->total_cost),
                    'preferred_lot_id' => $line->preferred_lot_id,
                ],
            )->values()),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
