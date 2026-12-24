<?php

declare(strict_types=1);

namespace App\Modules\Parties\Services;

use App\Modules\Parties\Models\PartyLedgerEntry;
use App\Modules\Payments\Models\Payment;
use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Sales\Models\SalesInvoice;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Collection;

final class PartyLedgerDetailsEnricher
{
    /**
     * Batch-loads invoice/return line items and payment metadata for ledger rows (no N+1).
     *
     * @param  Collection<int, PartyLedgerEntry>  $entries
     * @return array<int, array{
     *     reference_number: ?string,
     *     lines: list<array{
     *         item_name: string,
     *         unit: string,
     *         quantity: string,
     *         unit_price: string,
     *         subtotal: string,
     *         rolls_count: ?int,
     *         condition: ?string
     *     }>,
     *     payment_meta: ?array{
     *         method: string,
     *         kind: string,
     *         cheque_number: ?string,
     *         due_date: ?string,
     *         notes: ?string
     *     }
     * }>
     */
    public function enrich(Collection $entries): array
    {
        $salesIds = $this->idsFor($entries, 'sales_invoice');
        $purchaseIds = $this->idsFor($entries, 'purchase_invoice');
        $returnIds = $this->idsFor($entries, 'return');
        $paymentIds = $this->idsFor($entries, 'payment');

        $salesById = $salesIds === [] ? collect() : SalesInvoice::query()
            ->with('items.item:id,name,unit')
            ->whereIn('id', $salesIds)
            ->get()
            ->keyBy('id');

        $purchasesById = $purchaseIds === [] ? collect() : PurchaseInvoice::query()
            ->with('items.item:id,name,unit')
            ->whereIn('id', $purchaseIds)
            ->get()
            ->keyBy('id');

        $returnsById = $returnIds === [] ? collect() : ReturnDocument::query()
            ->with('items.item:id,name,unit')
            ->whereIn('id', $returnIds)
            ->get()
            ->keyBy('id');

        $paymentsById = $paymentIds === [] ? collect() : Payment::query()
            ->whereIn('id', $paymentIds)
            ->get()
            ->keyBy('id');

        $result = [];
        foreach ($entries as $entry) {
            $refId = $entry->reference_id !== null ? (int) $entry->reference_id : null;
            $payload = [
                'reference_number' => null,
                'lines' => [],
                'payment_meta' => null,
            ];

            if ($refId !== null) {
                $payload = match ($entry->reference_type) {
                    'sales_invoice' => $this->fromSalesInvoice($salesById->get($refId)),
                    'purchase_invoice' => $this->fromPurchaseInvoice($purchasesById->get($refId)),
                    'return' => $this->fromReturn($returnsById->get($refId)),
                    'payment' => $this->fromPayment($paymentsById->get($refId)),
                    default => $payload,
                };
            }

            $result[(int) $entry->id] = $payload;
        }

        return $result;
    }

    /**
     * @param  Collection<int, PartyLedgerEntry>  $entries
     * @return list<int>
     */
    private function idsFor(Collection $entries, string $referenceType): array
    {
        return $entries
            ->filter(static fn (PartyLedgerEntry $e): bool => $e->reference_type === $referenceType && $e->reference_id !== null)
            ->pluck('reference_id')
            ->map(static fn (mixed $id): int => (int) $id)
            ->unique()
            ->values()
            ->all();
    }

    /**
     * @return array{reference_number: ?string, lines: list<array<string, mixed>>, payment_meta: null}
     */
    private function fromSalesInvoice(?SalesInvoice $invoice): array
    {
        if ($invoice === null) {
            return ['reference_number' => null, 'lines' => [], 'payment_meta' => null];
        }

        $lines = [];
        foreach ($invoice->items as $item) {
            $lines[] = [
                'item_name' => (string) ($item->item?->name ?? 'صنف'),
                'unit' => (string) ($item->item?->unit ?? 'piece'),
                'quantity' => DecimalMath::qty((string) $item->quantity),
                'unit_price' => DecimalMath::money((string) $item->unit_price),
                'price_mode' => $item->price_mode !== null ? (string) $item->price_mode : null,
                'quoted_price' => $item->quoted_price !== null ? DecimalMath::money((string) $item->quoted_price) : null,
                'subtotal' => DecimalMath::money((string) $item->subtotal),
                'rolls_count' => null,
                'condition' => $item->stock_bucket === 'damaged' ? 'damaged' : null,
            ];
        }

        return [
            'reference_number' => (string) $invoice->invoice_number,
            'lines' => $lines,
            'payment_meta' => null,
        ];
    }

    /**
     * @return array{reference_number: ?string, lines: list<array<string, mixed>>, payment_meta: null}
     */
    private function fromPurchaseInvoice(?PurchaseInvoice $invoice): array
    {
        if ($invoice === null) {
            return ['reference_number' => null, 'lines' => [], 'payment_meta' => null];
        }

        $lines = [];
        foreach ($invoice->items as $item) {
            $lines[] = [
                'item_name' => (string) ($item->item?->name ?? 'صنف'),
                'unit' => (string) ($item->item?->unit ?? 'kg'),
                'quantity' => DecimalMath::qty((string) $item->quantity),
                'unit_price' => DecimalMath::money((string) $item->unit_price),
                'subtotal' => DecimalMath::money((string) $item->subtotal),
                'rolls_count' => $item->rolls_count !== null ? (int) $item->rolls_count : null,
                'condition' => null,
            ];
        }

        return [
            'reference_number' => (string) $invoice->invoice_number,
            'lines' => $lines,
            'payment_meta' => null,
        ];
    }

    /**
     * @return array{reference_number: ?string, lines: list<array<string, mixed>>, payment_meta: null}
     */
    private function fromReturn(?ReturnDocument $doc): array
    {
        if ($doc === null) {
            return ['reference_number' => null, 'lines' => [], 'payment_meta' => null];
        }

        $lines = [];
        foreach ($doc->items as $item) {
            $lines[] = [
                'item_name' => (string) ($item->item?->name ?? 'صنف'),
                'unit' => (string) ($item->item?->unit ?? 'piece'),
                'quantity' => DecimalMath::qty((string) $item->quantity),
                'unit_price' => DecimalMath::money((string) $item->unit_price),
                'subtotal' => DecimalMath::money((string) $item->subtotal),
                'rolls_count' => null,
                'condition' => (string) $item->condition,
            ];
        }

        return [
            'reference_number' => (string) $doc->return_number,
            'lines' => $lines,
            'payment_meta' => null,
        ];
    }

    /**
     * @return array{reference_number: ?string, lines: list<never>, payment_meta: ?array<string, mixed>}
     */
    private function fromPayment(?Payment $payment): array
    {
        if ($payment === null) {
            return ['reference_number' => null, 'lines' => [], 'payment_meta' => null];
        }

        return [
            'reference_number' => (string) $payment->payment_number,
            'lines' => [],
            'payment_meta' => [
                'method' => (string) $payment->method,
                'kind' => (string) $payment->kind,
                'cheque_number' => $payment->cheque_number,
                'due_date' => $payment->due_date?->format('Y-m-d'),
                'notes' => $payment->notes,
            ],
        ];
    }
}
