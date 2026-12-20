<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Services;

use App\Modules\Purchases\Contracts\PurchasePriceReaderInterface;
use App\Modules\Purchases\Models\PurchaseInvoiceItem;
use App\Support\Math\DecimalMath;

final class EloquentPurchasePriceReader implements PurchasePriceReaderInterface
{
    public function findLastSupplierUnitPrice(int $partyId, int $itemId): ?string
    {
        $price = PurchaseInvoiceItem::query()
            ->select('purchase_invoice_items.unit_price')
            ->join('purchase_invoices', 'purchase_invoices.id', '=', 'purchase_invoice_items.purchase_invoice_id')
            ->where('purchase_invoices.party_id', $partyId)
            ->where('purchase_invoices.status', 'posted')
            ->where('purchase_invoice_items.item_id', $itemId)
            ->orderByDesc('purchase_invoices.invoice_date')
            ->orderByDesc('purchase_invoices.id')
            ->orderByDesc('purchase_invoice_items.id')
            ->value('purchase_invoice_items.unit_price');

        return $price !== null ? DecimalMath::money((string) $price) : null;
    }

    public function hasPurchasesForItem(int $itemId): bool
    {
        return PurchaseInvoiceItem::query()->where('item_id', $itemId)->exists();
    }
}
