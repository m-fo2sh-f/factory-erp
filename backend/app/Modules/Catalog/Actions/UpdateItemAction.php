<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Catalog\Models\ItemPackagingDefault;
use App\Support\Math\DecimalMath;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class UpdateItemAction
{
    /**
     * @param  array{code?: ?string, name: string, type: string, unit: string, description?: ?string, min_stock?: ?string, default_cost_price?: ?string, default_sale_price?: ?string, is_active?: bool}  $data
     */
    public function execute(Item $item, array $data): Item
    {
        return DB::transaction(function () use ($item, $data): Item {
            /** @var Item $locked */
            $locked = Item::query()
                ->where('id', $item->id)
                ->lockForUpdate()
                ->firstOrFail();

            $hasStock = ! DecimalMath::isZero((string) $locked->current_stock)
                || ! DecimalMath::isZero((string) $locked->damaged_stock);

            if ($data['type'] !== $locked->type) {
                $usedInPackaging = ItemPackagingDefault::query()
                    ->where('finished_item_id', $locked->id)
                    ->orWhere('supply_item_id', $locked->id)
                    ->exists();

                if ($hasStock || $usedInPackaging) {
                    throw ValidationException::withMessages([
                        'type' => ['لا يمكن تغيير نوع الصنف لوجود رصيد بالمخزن أو ارتباطه بتغليف موديل'],
                    ]);
                }
            }

            if ($data['unit'] !== $locked->unit && $hasStock) {
                throw ValidationException::withMessages([
                    'unit' => ['لا يمكن تغيير وحدة القياس طالما يوجد رصيد فعلي للصنف في المخزن'],
                ]);
            }

            $code = StringNormalizer::nullableTrim($data['code'] ?? null) ?? $locked->code;
            $unit = $data['unit'];
            $minStock = StringNormalizer::nullableTrim($data['min_stock'] ?? null);
            $costPrice = StringNormalizer::nullableTrim($data['default_cost_price'] ?? null);

            $salePrice = $locked->default_sale_price;
            if (array_key_exists('default_sale_price', $data)) {
                $normalizedSale = StringNormalizer::nullableTrim($data['default_sale_price']);
                $salePrice = $normalizedSale !== null ? DecimalMath::money($normalizedSale) : null;
            }

            $locked->update([
                'code' => $code,
                'name' => trim($data['name']),
                'type' => $data['type'],
                'unit' => $unit,
                'pieces_per_unit' => $unit === 'dozen' ? 12 : 1,
                'description' => StringNormalizer::nullableTrim($data['description'] ?? null),
                'min_stock' => $minStock !== null ? DecimalMath::qty($minStock) : (string) $locked->min_stock,
                'default_cost_price' => $costPrice !== null ? DecimalMath::money($costPrice) : (string) $locked->default_cost_price,
                'default_sale_price' => $salePrice,
                'is_active' => $data['is_active'] ?? $locked->is_active,
            ]);

            return $locked->refresh()->load('packagingDefaults.supplyItem');
        });
    }
}
