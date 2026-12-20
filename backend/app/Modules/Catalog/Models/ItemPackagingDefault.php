<?php

declare(strict_types=1);

namespace App\Modules\Catalog\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['finished_item_id', 'supply_item_id', 'qty_per_piece'])]
class ItemPackagingDefault extends Model
{
    protected $table = 'item_packaging_defaults';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'qty_per_piece' => 'decimal:3',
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
     * @return BelongsTo<Item, $this>
     */
    public function supplyItem(): BelongsTo
    {
        return $this->belongsTo(Item::class, 'supply_item_id');
    }
}
