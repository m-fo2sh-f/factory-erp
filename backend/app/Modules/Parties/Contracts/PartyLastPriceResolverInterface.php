<?php

declare(strict_types=1);

namespace App\Modules\Parties\Contracts;

interface PartyLastPriceResolverInterface
{
    /**
     * @return array{unit_price: string, source: string}
     */
    public function resolve(int $partyId, int $itemId): array;
}
