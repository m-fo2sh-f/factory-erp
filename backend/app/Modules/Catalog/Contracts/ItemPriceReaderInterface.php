<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Contracts;

interface ItemPriceReaderInterface
{
    /**
     * @return array{default_cost_price: string, default_sale_price: ?string}
     */
    public function getDefaultPrices(int $itemId): array;
}
