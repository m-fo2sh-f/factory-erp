<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Contracts;

use App\Modules\Inventory\Models\StockLot;

interface StockLotReceiverInterface
{
    public function receiveLot(
        int $itemId,
        ?int $partyId,
        string $sourceType,
        ?int $sourceId,
        string $quantity,
        string $unitCost,
        string $receivedDate,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?int $rollsCount = null,
        ?string $notes = null,
    ): StockLot;

    public function reverseReceivedLot(
        string $sourceType,
        int $sourceId,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?string $notes = null,
    ): void;
}
