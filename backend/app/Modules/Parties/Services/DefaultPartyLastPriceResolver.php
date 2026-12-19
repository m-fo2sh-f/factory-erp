<?php

declare(strict_types=1);

namespace App\Modules\Parties\Services;

use App\Modules\Catalog\Models\Item;
use App\Modules\Parties\Contracts\PartyLastPriceResolverInterface;
use App\Modules\Parties\Models\Party;
use App\Support\Math\DecimalMath;

final class DefaultPartyLastPriceResolver implements PartyLastPriceResolverInterface
{
    /**
     * @return array{unit_price: string, source: string}
     */
    public function resolve(int $partyId, int $itemId): array
    {
        $party = Party::query()->findOrFail($partyId);
        $item = Item::query()->findOrFail($itemId);

        if ($party->type === 'trader') {
            $price = $item->default_sale_price !== null
                ? DecimalMath::money((string) $item->default_sale_price)
                : '0.00';

            return [
                'unit_price' => $price,
                'source' => 'item_default_sale_price',
            ];
        }

        return [
            'unit_price' => DecimalMath::money((string) $item->default_cost_price),
            'source' => 'item_default_cost_price',
        ];
    }
}
