<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Services;

use App\Modules\Inventory\Models\StockMovement;

final class StockMovementRecorder
{
    public function record(
        int $itemId,
        ?int $stockLotId,
        string $stockBucket,
        string $direction,
        string $quantity,
        string $unitCost,
        string $stockAfter,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?string $notes = null,
    ): StockMovement {
        return StockMovement::query()->create([
            'item_id' => $itemId,
            'stock_lot_id' => $stockLotId,
            'stock_bucket' => $stockBucket,
            'direction' => $direction,
            'quantity' => $quantity,
            'unit_cost' => $unitCost,
            'stock_after' => $stockAfter,
            'reference_type' => $referenceType,
            'reference_id' => $referenceId,
            'notes' => $notes,
            'created_by' => $createdBy,
            'created_at' => now(),
        ]);
    }
}
