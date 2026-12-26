<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Services;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class IssueStockLotService implements StockLotIssuerInterface
{
    public function __construct(
        private readonly StockLotAllocator $allocator,
        private readonly StockMovementRecorder $movements,
    ) {}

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
    ): array {
        $safeQty = DecimalMath::qty($quantity);

        return DB::transaction(function () use (
            $itemId,
            $safeQty,
            $allocatableType,
            $allocatableId,
            $referenceType,
            $referenceId,
            $createdBy,
            $preferredLotId,
            $notes,
        ): array {
            /** @var Item $item */
            $item = Item::query()->where('id', $itemId)->lockForUpdate()->firstOrFail();

            if (DecimalMath::lt((string) $item->current_stock, $safeQty)) {
                $unitLabels = [
                    'kg' => 'كيلو',
                    'piece' => 'قطعة',
                    'dozen' => 'دستة',
                    'cone' => 'بكرة',
                    'pack' => 'باكو',
                ];
                $unitWord = $unitLabels[$item->unit] ?? $item->unit;
                $availableText = "{$item->current_stock} {$unitWord}";
                if ($item->unit === 'dozen') {
                    $pieces = DecimalMath::mul((string) $item->current_stock, (string) max(1, (int) $item->pieces_per_unit), 0);
                    $availableText = "{$pieces} قطعة ({$item->current_stock} دستة)";
                }

                throw ValidationException::withMessages([
                    'quantity' => ["الرصيد المتاح للصنف ({$item->name}) هو {$availableText} فقط"],
                ]);
            }

            $result = $this->allocator->allocate(
                itemId: $item->id,
                quantity: $safeQty,
                allocatableType: $allocatableType,
                allocatableId: $allocatableId,
                preferredLotId: $preferredLotId,
            );

            $runningStock = (string) $item->current_stock;
            foreach ($result['allocations'] as $alloc) {
                $runningStock = DecimalMath::subQty($runningStock, $alloc['quantity']);

                $this->movements->record(
                    itemId: $item->id,
                    stockLotId: $alloc['stock_lot_id'],
                    stockBucket: 'normal',
                    direction: 'out',
                    quantity: $alloc['quantity'],
                    unitCost: $alloc['unit_cost'],
                    stockAfter: $runningStock,
                    referenceType: $referenceType,
                    referenceId: $referenceId,
                    createdBy: $createdBy,
                    notes: $notes,
                );
            }

            $item->update(['current_stock' => $runningStock]);

            return $result;
        });
    }

    /**
     * Strictly issues from ONE exact StockLot (no fallback to FIFO or other suppliers).
     *
     * @return array{total_cost: string, allocations: list<array{stock_lot_id: int, quantity: string, unit_cost: string}>}
     */
    public function issueFromExactLot(
        int $itemId,
        int $lotId,
        string $quantity,
        string $allocatableType,
        int $allocatableId,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?string $notes = null,
    ): array {
        $safeQty = DecimalMath::qty($quantity);

        return DB::transaction(function () use (
            $itemId,
            $lotId,
            $safeQty,
            $allocatableType,
            $allocatableId,
            $referenceType,
            $referenceId,
            $createdBy,
            $notes,
        ): array {
            /** @var Item $item */
            $item = Item::query()->where('id', $itemId)->lockForUpdate()->firstOrFail();

            if (DecimalMath::lt((string) $item->current_stock, $safeQty)) {
                throw ValidationException::withMessages([
                    'quantity' => ["الرصيد المتاح للصنف ({$item->name}) هو {$item->current_stock} فقط"],
                ]);
            }

            $result = $this->allocator->allocateStrictLot(
                itemId: $item->id,
                lotId: $lotId,
                quantity: $safeQty,
                allocatableType: $allocatableType,
                allocatableId: $allocatableId,
            );

            $runningStock = (string) $item->current_stock;
            foreach ($result['allocations'] as $alloc) {
                $runningStock = DecimalMath::subQty($runningStock, $alloc['quantity']);
                $this->movements->record(
                    itemId: $item->id,
                    stockLotId: $alloc['stock_lot_id'],
                    stockBucket: 'normal',
                    direction: 'out',
                    quantity: $alloc['quantity'],
                    unitCost: $alloc['unit_cost'],
                    stockAfter: $runningStock,
                    referenceType: $referenceType,
                    referenceId: $referenceId,
                    createdBy: $createdBy,
                    notes: $notes,
                );
            }

            $item->update(['current_stock' => $runningStock]);

            return $result;
        });
    }

    public function restoreAllocatedLots(
        int $itemId,
        string $allocatableType,
        int $allocatableId,
        string $referenceType,
        int $referenceId,
        int $createdBy,
        ?string $notes = null,
        bool $requireAllocations = false,
    ): void {
        DB::transaction(function () use (
            $itemId,
            $allocatableType,
            $allocatableId,
            $referenceType,
            $referenceId,
            $createdBy,
            $notes,
            $requireAllocations,
        ): void {
            /** @var Item $item */
            $item = Item::query()->where('id', $itemId)->lockForUpdate()->firstOrFail();
            $restored = $this->allocator->restore($item->id, $allocatableType, $allocatableId, $requireAllocations);

            $runningStock = (string) $item->current_stock;
            foreach ($restored as $entry) {
                $runningStock = DecimalMath::addQty($runningStock, $entry['quantity']);

                $this->movements->record(
                    itemId: $item->id,
                    stockLotId: $entry['stock_lot_id'],
                    stockBucket: 'normal',
                    direction: 'in',
                    quantity: $entry['quantity'],
                    unitCost: $entry['unit_cost'],
                    stockAfter: $runningStock,
                    referenceType: $referenceType,
                    referenceId: $referenceId,
                    createdBy: $createdBy,
                    notes: $notes,
                );
            }

            $item->update(['current_stock' => $runningStock]);
        });
    }
}
