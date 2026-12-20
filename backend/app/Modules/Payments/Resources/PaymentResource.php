<?php

declare(strict_types=1);

namespace App\Modules\Payments\Resources;

use App\Modules\Payments\Models\Payment;
use App\Support\Math\DecimalMath;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Payment
 */
final class PaymentResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'payment_number' => $this->payment_number,
            'party_id' => $this->party_id,
            'party_name' => $this->whenLoaded('party', fn (): string => $this->party->name),
            'party_type' => $this->whenLoaded('party', fn (): string => $this->party->type),
            'direction' => $this->direction,
            'kind' => $this->kind,
            'method' => $this->method,
            'amount' => DecimalMath::money((string) $this->amount),
            'cheque_number' => $this->cheque_number,
            'due_date' => $this->due_date?->format('Y-m-d'),
            'status' => $this->status,
            'payment_date' => $this->payment_date->format('Y-m-d'),
            'cleared_at' => $this->cleared_at?->toIso8601String(),
            'reference_type' => $this->reference_type,
            'reference_id' => $this->reference_id,
            'notes' => $this->notes,
        ];
    }
}
