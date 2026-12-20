<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Contracts;

interface StockLotQueryInterface
{
    /**
     * @return list<array{
     *     id: int,
     *     party_id: ?int,
     *     supplier_name: ?string,
     *     source_type: string,
     *     rolls_count: ?int,
     *     unit_cost: string,
     *     initial_qty: string,
     *     remaining_qty: string,
     *     received_date: string,
     *     notes: ?string,
     * }>
     */
    public function getActiveLotsForItem(int $itemId): array;

    public function hasItemHistory(int $itemId): bool;
}
