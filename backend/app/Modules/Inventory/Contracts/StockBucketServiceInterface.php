<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Contracts;

interface StockBucketServiceInterface
{
    public function receiveDamaged(
        int $itemId,
        string $quantity,
        string $unitCost,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?string $notes = null,
    ): string;

    public function issueDamaged(
        int $itemId,
        string $quantity,
        string $unitCost,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?string $notes = null,
    ): string;
}
