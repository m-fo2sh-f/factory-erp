<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'code',
    'name',
    'type',
    'unit',
    'pieces_per_unit',
    'description',
    'image_path',
    'current_stock',
    'damaged_stock',
    'min_stock',
    'default_cost_price',
    'default_sale_price',
    'is_active',
])]
class Item extends Model
{
    protected $table = 'items';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'pieces_per_unit' => 'integer',
            'current_stock' => 'decimal:3',
            'damaged_stock' => 'decimal:3',
            'min_stock' => 'decimal:3',
            'default_cost_price' => 'decimal:2',
            'default_sale_price' => 'decimal:2',
            'is_active' => 'boolean',
        ];
    }

    /**
     * @return HasMany<ItemPackagingDefault, $this>
     */
    public function packagingDefaults(): HasMany
    {
        return $this->hasMany(ItemPackagingDefault::class, 'finished_item_id');
    }
}
