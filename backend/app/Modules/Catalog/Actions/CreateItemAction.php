<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Actions;

use App\Modules\Catalog\Models\Item;
use App\Support\Math\DecimalMath;
use App\Support\Sequences\NumberSequenceInterface;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;

final class CreateItemAction
{
    private const array TYPE_PREFIXES = [
        'fabric' => 'FAB',
        'supply' => 'SUP',
        'finished' => 'FIN',
    ];

    public function __construct(
        private readonly NumberSequenceInterface $sequences,
    ) {}

    /**
     * @param  array{code?: ?string, name: string, type: string, unit: string, description?: ?string, min_stock?: ?string, default_cost_price?: ?string, default_sale_price?: ?string, is_active?: bool}  $data
     */
    public function execute(array $data): Item
    {
        return DB::transaction(function () use ($data): Item {
            $providedCode = StringNormalizer::nullableTrim($data['code'] ?? null);
            $code = $providedCode ?? $this->generateUniqueCode($data['type']);

            $unit = $data['unit'];
            $minStock = StringNormalizer::nullableTrim($data['min_stock'] ?? null) ?? '0.000';
            $costPrice = StringNormalizer::nullableTrim($data['default_cost_price'] ?? null) ?? '0.00';
            $salePrice = StringNormalizer::nullableTrim($data['default_sale_price'] ?? null);

            return Item::query()->create([
                'code' => $code,
                'name' => trim($data['name']),
                'type' => $data['type'],
                'unit' => $unit,
                'pieces_per_unit' => $unit === 'dozen' ? 12 : 1,
                'description' => StringNormalizer::nullableTrim($data['description'] ?? null),
                'current_stock' => '0.000',
                'damaged_stock' => '0.000',
                'min_stock' => DecimalMath::qty($minStock),
                'default_cost_price' => DecimalMath::money($costPrice),
                'default_sale_price' => $salePrice !== null ? DecimalMath::money($salePrice) : null,
                'is_active' => $data['is_active'] ?? true,
            ]);
        });
    }

    private function generateUniqueCode(string $type): string
    {
        $prefix = self::TYPE_PREFIXES[$type] ?? 'ITM';
        $sequenceKey = "item_{$type}";

        do {
            $candidate = $this->sequences->next($sequenceKey, $prefix, 4);
        } while (Item::query()->where('code', $candidate)->exists());

        return $candidate;
    }
}
