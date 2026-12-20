<?php

declare(strict_types=1);

namespace App\Modules\Sales\Services;

use App\Modules\Sales\Contracts\SalesPriceReaderInterface;
use App\Modules\Sales\Models\SalesInvoiceItem;
use App\Support\Math\DecimalMath;

final class EloquentSalesPriceReader implements SalesPriceReaderInterface
{
    public function findLastTraderUnitPrice(int $partyId, int $itemId): ?string
    {
        $price = SalesInvoiceItem::query()
            ->select('sales_invoice_items.unit_price')
            ->join('sales_invoices', 'sales_invoices.id', '=', 'sales_invoice_items.sales_invoice_id')
            ->where('sales_invoices.party_id', $partyId)
            ->where('sales_invoices.status', 'posted')
            ->where('sales_invoice_items.item_id', $itemId)
            ->where('sales_invoice_items.stock_bucket', 'normal')
            ->orderByDesc('sales_invoices.invoice_date')
            ->orderByDesc('sales_invoices.id')
            ->orderByDesc('sales_invoice_items.id')
            ->value('sales_invoice_items.unit_price');

        return $price !== null ? DecimalMath::money((string) $price) : null;
    }

    public function hasSalesForItem(int $itemId): bool
    {
        return SalesInvoiceItem::query()->where('item_id', $itemId)->exists();
    }
}
