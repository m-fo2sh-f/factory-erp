<?php

declare(strict_types=1);

namespace App\Modules\Production\Models;

use App\Modules\Catalog\Models\Item;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ShopFloorIssueItem extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'shop_floor_issue_id',
        'item_id',
        'quantity',
        'total_cost',
        'preferred_lot_id',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'decimal:3',
            'total_cost' => 'decimal:2',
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
