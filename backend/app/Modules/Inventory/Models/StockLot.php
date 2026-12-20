<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Models;

use App\Modules\Catalog\Models\Item;
use App\Modules\Parties\Models\Party;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StockLot extends Model
{
    protected $fillable = [
        'item_id',
        'party_id',
        'source_type',
        'source_id',
        'rolls_count',
        'unit_cost',
        'initial_qty',
        'remaining_qty',
        'received_date',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'rolls_count' => 'integer',
            'unit_cost' => 'decimal:4',
            'initial_qty' => 'decimal:3',
            'remaining_qty' => 'decimal:3',
            'received_date' => 'date:Y-m-d',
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
