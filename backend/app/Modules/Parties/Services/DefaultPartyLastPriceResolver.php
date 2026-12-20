<?php

declare(strict_types=1);

namespace App\Modules\Parties\Services;

use App\Modules\Catalog\Contracts\ItemPriceReaderInterface;
use App\Modules\Parties\Contracts\PartyLastPriceResolverInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Purchases\Contracts\PurchasePriceReaderInterface;

final class DefaultPartyLastPriceResolver implements PartyLastPriceResolverInterface
{
    public function __construct(
        private readonly ItemPriceReaderInterface $itemPrices,
        private readonly PurchasePriceReaderInterface $purchasePrices,
    ) {}

    /**
     * @return array{unit_price: string, source: string}
     */
    public function resolve(int $partyId, int $itemId): array
    {
        $party = Party::query()->select(['id', 'type'])->findOrFail($partyId);
        $prices = $this->itemPrices->getDefaultPrices($itemId);

        if ($party->type === 'trader') {
            return [
                'unit_price' => $prices['default_sale_price'] ?? '0.00',
                'source' => 'item_default_sale_price',
            ];
        }

        $lastPurchase = $this->purchasePrices->findLastSupplierUnitPrice($partyId, $itemId);
        if ($lastPurchase !== null) {
            return [
                'unit_price' => $lastPurchase,
                'source' => 'last_purchase_invoice',
            ];
        }

        return [
            'unit_price' => $prices['default_cost_price'],
            'source' => 'item_default_cost_price',
        ];
    }
}
