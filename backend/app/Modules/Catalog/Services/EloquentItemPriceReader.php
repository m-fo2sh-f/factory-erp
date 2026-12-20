<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Services;

use App\Modules\Catalog\Contracts\ItemPriceReaderInterface;
use App\Modules\Catalog\Models\Item;
use App\Support\Math\DecimalMath;

final class EloquentItemPriceReader implements ItemPriceReaderInterface
{
    /**
     * @return array{default_cost_price: string, default_sale_price: ?string}
     */
    public function getDefaultPrices(int $itemId): array
    {
        $item = Item::query()
            ->select(['id', 'default_cost_price', 'default_sale_price'])
            ->findOrFail($itemId);

        return [
            'default_cost_price' => DecimalMath::money((string) $item->default_cost_price),
            'default_sale_price' => $item->default_sale_price !== null
                ? DecimalMath::money((string) $item->default_sale_price)
                : null,
        ];
    }
}
