<?php

declare(strict_types=1);

namespace App\Modules\Production\Models;

use App\Modules\Catalog\Models\Item;
use App\Modules\Parties\Models\Party;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StockAdjustment extends Model
{
    protected $fillable = [
        'adjustment_number',
        'item_id',
        'stock_bucket',
        'adjustment_type',
        'system_qty_before',
        'actual_qty_after',
        'diff_qty',
        'unit_cost',
        'total_cost',
        'party_id',
        'adjustment_date',
        'status',
        'cancelled_at',
        'notes',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'system_qty_before' => 'decimal:3',
            'actual_qty_after' => 'decimal:3',
            'diff_qty' => 'decimal:3',
            'unit_cost' => 'decimal:4',
            'total_cost' => 'decimal:2',
            'adjustment_date' => 'date:Y-m-d',
        ];
    }

    /**
     * @return BelongsTo<Item, $this>
     */
    public function item(): BelongsTo
    {
        return $this->belongsTo(Item::class);
    }

    /**
     * @return BelongsTo<Party, $this>
     */
    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Party::class, 'party_id');
    }
}
