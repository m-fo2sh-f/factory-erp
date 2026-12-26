<?php

declare(strict_types=1);

namespace App\Modules\Inventory\Models;

use Illuminate\Database\Eloquent\Model;

class DamagedStockLot extends Model
{
    protected $table = 'damaged_stock_lots';

    protected $fillable = [
        'item_id',
        'source_type',
        'source_id',
        'return_item_id',
        'unit_cost',
        'initial_qty',
        'remaining_qty',
        'received_date',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'unit_cost' => 'decimal:4',
            'initial_qty' => 'decimal:3',
            'remaining_qty' => 'decimal:3',
            'received_date' => 'date:Y-m-d',
        ];
    }
}
