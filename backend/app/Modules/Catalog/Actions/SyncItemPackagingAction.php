<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Catalog\Models\ItemPackagingDefault;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class SyncItemPackagingAction
{
    /**
     * @param  array<int, array{supply_item_id: int, qty_per_piece: string|int}>  $entries
     */
    public function execute(Item $finishedItem, array $entries): Item
    {
        if ($finishedItem->type !== 'finished') {
            throw ValidationException::withMessages([
                'item' => ['ضبط التغليف الافتراضي متاح للمنتج التام فقط'],
            ]);
        }

        return DB::transaction(function () use ($finishedItem, $entries): Item {
            /** @var Item $locked */
            $locked = Item::query()
                ->where('id', $finishedItem->id)
                ->lockForUpdate()
                ->firstOrFail();

            $supplyIds = array_map(
                static fn (array $entry): int => (int) $entry['supply_item_id'],
                $entries,
            );

            if ($supplyIds !== []) {
                $supplies = Item::query()
                    ->whereIn('id', $supplyIds)
                    ->get()
                    ->keyBy('id');

                foreach ($entries as $index => $entry) {
                    $supplyId = (int) $entry['supply_item_id'];
                    $supply = $supplies->get($supplyId);

                    if ($supply === null || $supply->type !== 'supply') {
                        throw ValidationException::withMessages([
                            "items.{$index}.supply_item_id" => ['يجب اختيار صنف من نوع مستلزمات وتغليف فقط'],
                        ]);
                    }

                    $qty = DecimalMath::qty($entry['qty_per_piece']);
                    if (! DecimalMath::isPositive($qty)) {
                        throw ValidationException::withMessages([
                            "items.{$index}.qty_per_piece" => ['الكمية لكل قطعة يجب أن تكون أكبر من صفر'],
                        ]);
                    }
                }
            }

            ItemPackagingDefault::query()
                ->where('finished_item_id', $locked->id)
                ->delete();

            foreach ($entries as $entry) {
                ItemPackagingDefault::query()->create([
                    'finished_item_id' => $locked->id,
                    'supply_item_id' => (int) $entry['supply_item_id'],
                    'qty_per_piece' => DecimalMath::qty($entry['qty_per_piece']),
                ]);
            }

            return $locked->refresh()->load('packagingDefaults.supplyItem');
        });
    }
}
