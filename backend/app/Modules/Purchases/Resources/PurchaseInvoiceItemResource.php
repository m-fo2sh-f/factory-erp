<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Resources;

use App\Modules\Purchases\Models\PurchaseInvoiceItem;
use App\Support\Math\DecimalMath;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin PurchaseInvoiceItem
 */
final class PurchaseInvoiceItemResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'item_id' => $this->item_id,
            'item_name' => $this->whenLoaded('item', fn (): string => $this->item->name),
            'item_unit' => $this->whenLoaded('item', fn (): string => $this->item->unit),
            'item_type' => $this->whenLoaded('item', fn (): string => $this->item->type),
            'rolls_count' => $this->rolls_count,
            'gross_quantity' => DecimalMath::qty((string) $this->gross_quantity),
            'tare_weight' => DecimalMath::qty((string) $this->tare_weight),
            'quantity' => DecimalMath::qty((string) $this->quantity),
            'unit_price' => DecimalMath::money((string) $this->unit_price),
            'subtotal' => DecimalMath::money((string) $this->subtotal),
        ];
    }
}
