<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Catalog\Resources\ItemResource;
use App\Modules\Inventory\Contracts\StockLotQueryInterface;

final class ShowItemDetailsAction
{
    public function __construct(
        private readonly StockLotQueryInterface $lotQueries,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function execute(Item $item): array
    {
        $item->load('packagingDefaults.supplyItem');
        $data = ItemResource::make($item)->resolve();
        $data['stock_lots'] = $this->lotQueries->getActiveLotsForItem($item->id);

        return $data;
    }
}
