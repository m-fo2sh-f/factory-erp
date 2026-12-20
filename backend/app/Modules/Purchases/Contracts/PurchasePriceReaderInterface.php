<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Contracts;

interface PurchasePriceReaderInterface
{
    public function findLastSupplierUnitPrice(int $partyId, int $itemId): ?string;

    public function hasPurchasesForItem(int $itemId): bool;
}
