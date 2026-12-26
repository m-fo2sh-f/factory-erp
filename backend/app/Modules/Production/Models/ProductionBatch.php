<?php

declare(strict_types=1);

namespace App\Modules\Production\Models;

use App\Modules\Catalog\Models\Item;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProductionBatch extends Model
{
    protected $fillable = [
        'batch_code',
        'finished_item_id',
        'produced_quantity',
        'waste_kg',
        'total_material_cost',
        'unit_cost',
        'batch_date',
        'status',
        'cancelled_at',
        'notes',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'produced_quantity' => 'decimal:3',
            'waste_kg' => 'decimal:3',
            'total_material_cost' => 'decimal:2',
            'unit_cost' => 'decimal:4',
            'batch_date' => 'date:Y-m-d',
        ];
    }

    /**
     * @return BelongsTo<Item, $this>
     */
    public function finishedItem(): BelongsTo
    {
        return $this->belongsTo(Item::class, 'finished_item_id');
    }

    /**
     * @return HasMany<ProductionMaterial, $this>
     */
    public function materials(): HasMany
    {
        return $this->hasMany(ProductionMaterial::class);
    }
}
