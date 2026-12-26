<?php

declare(strict_types=1);

namespace App\Modules\Returns\Models;

use App\Modules\Catalog\Models\Item;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ReturnItem extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'return_id',
        'item_id',
        'sales_invoice_item_id',
        'purchase_invoice_item_id',
        'original_lot_id',
        'quantity',
        'unit_price',
        'subtotal',
        'unit_cost',
        'cogs_amount',
        'cost_source',
        'override_reason',
        'condition',
        'stock_lot_id',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'decimal:3',
            'unit_price' => 'decimal:2',
            'subtotal' => 'decimal:2',
            'unit_cost' => 'decimal:4',
            'cogs_amount' => 'decimal:2',
        ];
    }

    /**
     * @return BelongsTo<Item, $this>
     */
    public function item(): BelongsTo
    {
        return $this->belongsTo(Item::class);
    }
}
