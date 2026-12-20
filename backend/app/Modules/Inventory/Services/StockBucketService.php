<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Services;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class StockBucketService implements StockBucketServiceInterface
{
    public function __construct(
        private readonly StockMovementRecorder $movements,
    ) {}

    public function receiveDamaged(
        int $itemId,
        string $quantity,
        string $unitCost,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?string $notes = null,
    ): string {
        $safeQty = DecimalMath::qty($quantity);
        $safeCost = DecimalMath::cost($unitCost);

        if (! DecimalMath::isPositive($safeQty)) {
            throw ValidationException::withMessages([
                'quantity' => ['الكمية يجب أن تكون أكبر من صفر'],
            ]);
        }

        return DB::transaction(function () use ($itemId, $safeQty, $safeCost, $referenceType, $referenceId, $createdBy, $notes): string {
            /** @var Item $item */
            $item = Item::query()->where('id', $itemId)->lockForUpdate()->firstOrFail();
            $after = DecimalMath::addQty((string) $item->damaged_stock, $safeQty);
            $item->update(['damaged_stock' => $after]);

            $this->movements->record(
                itemId: $item->id,
                stockLotId: null,
                stockBucket: 'damaged',
                direction: 'in',
                quantity: $safeQty,
                unitCost: $safeCost,
                stockAfter: $after,
                referenceType: $referenceType,
                referenceId: $referenceId,
                createdBy: $createdBy,
                notes: $notes,
            );

            return $after;
        });
    }

    public function issueDamaged(
        int $itemId,
        string $quantity,
        string $unitCost,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?string $notes = null,
    ): string {
        $safeQty = DecimalMath::qty($quantity);
        $safeCost = DecimalMath::cost($unitCost);

        if (! DecimalMath::isPositive($safeQty)) {
            throw ValidationException::withMessages([
                'quantity' => ['الكمية يجب أن تكون أكبر من صفر'],
            ]);
        }

        return DB::transaction(function () use ($itemId, $safeQty, $safeCost, $referenceType, $referenceId, $createdBy, $notes): string {
            /** @var Item $item */
            $item = Item::query()->where('id', $itemId)->lockForUpdate()->firstOrFail();

            if (DecimalMath::lt((string) $item->damaged_stock, $safeQty)) {
                throw ValidationException::withMessages([
                    'quantity' => ["رصيد التوالف / الفرز التاني للصنف ({$item->name}) هو {$item->damaged_stock} فقط"],
                ]);
            }

            $after = DecimalMath::subQty((string) $item->damaged_stock, $safeQty);
            $item->update(['damaged_stock' => $after]);

            $this->movements->record(
                itemId: $item->id,
                stockLotId: null,
                stockBucket: 'damaged',
                direction: 'out',
                quantity: $safeQty,
                unitCost: $safeCost,
                stockAfter: $after,
                referenceType: $referenceType,
                referenceId: $referenceId,
                createdBy: $createdBy,
                notes: $notes,
            );

            return $after;
        });
    }
}
