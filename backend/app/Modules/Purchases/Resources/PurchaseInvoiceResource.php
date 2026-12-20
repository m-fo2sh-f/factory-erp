<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Resources;

use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Support\Math\DecimalMath;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin PurchaseInvoice
 */
final class PurchaseInvoiceResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $totalAmount = DecimalMath::money((string) $this->total_amount);
        $paidAmount = DecimalMath::money((string) $this->paid_amount);
        $previousBalance = DecimalMath::money((string) $this->previous_balance_snapshot);

        return [
            'id' => $this->id,
            'invoice_number' => $this->invoice_number,
            'supplier_invoice_ref' => $this->supplier_invoice_ref,
            'party_id' => $this->party_id,
            'supplier_name' => $this->whenLoaded('supplier', fn (): string => $this->supplier->name),
            'supplier_phone' => $this->whenLoaded('supplier', fn (): ?string => $this->supplier->phone),
            'invoice_date' => $this->invoice_date->format('Y-m-d'),
            'subtotal' => DecimalMath::money((string) $this->subtotal),
            'discount' => DecimalMath::money((string) $this->discount),
            'total_amount' => $totalAmount,
            'paid_amount' => $paidAmount,
            'remaining_amount' => DecimalMath::subMoney($totalAmount, $paidAmount),
            'previous_balance_snapshot' => $previousBalance,
            'total_with_previous' => DecimalMath::addMoney($previousBalance, DecimalMath::subMoney($totalAmount, $paidAmount)),
            'status' => $this->status,
            'notes' => $this->notes,
            'items' => PurchaseInvoiceItemResource::collection($this->whenLoaded('items')),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
