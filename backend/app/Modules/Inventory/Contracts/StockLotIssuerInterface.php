<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Contracts;

interface StockLotIssuerInterface
{
    /**
     * @return array{total_cost: string, allocations: list<array{stock_lot_id: int, quantity: string, unit_cost: string}>}
     */
    public function issueFromLots(
        int $itemId,
        string $quantity,
        string $allocatableType,
        int $allocatableId,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?int $preferredLotId = null,
        ?string $notes = null,
    ): array;

    public function restoreAllocatedLots(
        int $itemId,
        string $allocatableType,
        int $allocatableId,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?string $notes = null,
        bool $requireAllocations = false,
    ): void;
}
