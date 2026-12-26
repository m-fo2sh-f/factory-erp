<?php

declare(strict_types=1);

namespace App\Modules\Sales\Resources;

use App\Modules\Sales\Models\SalesInvoice;
use App\Modules\Sales\Models\SalesInvoiceItem;
use App\Support\Math\DecimalMath;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin SalesInvoice
 */
final class SalesInvoiceResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $totalAmount = DecimalMath::money((string) $this->total_amount);
        $paidAmount = DecimalMath::money((string) $this->paid_amount);
        $previousBalance = DecimalMath::money((string) $this->previous_balance_snapshot);
        $remaining = DecimalMath::subMoney($totalAmount, $paidAmount);

        $isOwner = $request->user()?->role === 'owner';

        return [
            'id' => $this->id,
            'invoice_number' => $this->invoice_number,
            'party_id' => $this->party_id,
            'trader_name' => $this->whenLoaded('trader', fn (): string => $this->trader->name),
            'trader_phone' => $this->whenLoaded('trader', fn (): ?string => $this->trader->phone),
            'invoice_date' => $this->invoice_date->format('Y-m-d'),
            'packages_count' => $this->packages_count,
            'subtotal' => DecimalMath::money((string) $this->subtotal),
            'discount' => DecimalMath::money((string) $this->discount),
            'total_amount' => $totalAmount,
            'paid_amount' => $paidAmount,
            'remaining_amount' => $remaining,
            'previous_balance_snapshot' => $previousBalance,
            'total_with_previous' => DecimalMath::addMoney($previousBalance, $remaining),
            'total_cogs' => $this->when($isOwner, DecimalMath::money((string) $this->total_cogs)),
            'status' => $this->status,
            'notes' => $this->notes,
            'items' => $this->whenLoaded('items', fn () => $this->items->map(
                static function (SalesInvoiceItem $line) use ($isOwner): array {
                    $row = [
                        'id' => $line->id,
                        'item_id' => $line->item_id,
                        'item_name' => $line->relationLoaded('item') ? $line->item->name : null,
                        'item_unit' => $line->relationLoaded('item') ? $line->item->unit : null,
                        'stock_bucket' => $line->stock_bucket,
                        'quantity' => DecimalMath::qty((string) $line->quantity),
                        'unit_price' => DecimalMath::money((string) $line->unit_price),
                        'subtotal' => DecimalMath::money((string) $line->subtotal),
                    ];
                    if ($isOwner) {
                        $row['cogs_amount'] = DecimalMath::money((string) $line->cogs_amount);
                    }

                    return $row;
                },
            )->values()),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
