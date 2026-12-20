<?php

declare(strict_types=1);

namespace App\Modules\Sales\Contracts;

interface SalesPriceReaderInterface
{
    public function findLastTraderUnitPrice(int $partyId, int $itemId): ?string;

    public function hasSalesForItem(int $itemId): bool;
}
