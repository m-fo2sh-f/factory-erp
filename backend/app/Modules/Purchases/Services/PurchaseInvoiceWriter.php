<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Services;

use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Purchases\Models\PurchaseInvoiceItem;
use App\Support\Sequences\NumberSequenceInterface;

final class PurchaseInvoiceWriter
{
    public function __construct(
        private readonly NumberSequenceInterface $sequences,
    ) {}

    /**
     * @param  array<string, mixed>  $header
     * @param  list<array<string, mixed>>  $preparedLines
     * @return array{invoice: PurchaseInvoice, items: list<PurchaseInvoiceItem>}
     */
    public function create(array $header, array $preparedLines): array
    {
        $invoiceNumber = $this->sequences->next('purchase_invoice', 'PINV', 6);

        $invoice = PurchaseInvoice::query()->create([
            'invoice_number' => $invoiceNumber,
            ...$header,
        ]);

        $createdItems = [];
        foreach ($preparedLines as $line) {
            $createdItems[] = PurchaseInvoiceItem::query()->create([
                'purchase_invoice_id' => $invoice->id,
                ...$line,
            ]);
        }

        return [
            'invoice' => $invoice,
            'items' => $createdItems,
        ];
    }
}
