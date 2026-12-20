<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Actions;

use App\Modules\Purchases\Models\PurchaseInvoice;

final class ShowPurchaseInvoiceAction
{
    public function execute(PurchaseInvoice $invoice): PurchaseInvoice
    {
        return $invoice->load(['supplier:id,name,phone,address,current_balance', 'items.item:id,code,name,unit,type']);
    }
}
