<?php

declare(strict_types=1);

namespace App\Modules\Sales\Models;

use App\Modules\Catalog\Models\Item;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SalesInvoiceItem extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'sales_invoice_id',
        'item_id',
        'stock_bucket',
        'quantity',
        'price_mode',
        'quoted_price',
        'unit_price',
        'subtotal',
        'cogs_amount',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'decimal:3',
            'quoted_price' => 'decimal:2',
            'unit_price' => 'decimal:2',
            'subtotal' => 'decimal:2',
            'cogs_amount' => 'decimal:2',
        ];
    }

    /**
     * @return BelongsTo<SalesInvoice, $this>
     */
    public function invoice(): BelongsTo
    {
        return $this->belongsTo(SalesInvoice::class, 'sales_invoice_id');
    }

    /**
     * @return BelongsTo<Item, $this>
     */
    public function item(): BelongsTo
    {
        return $this->belongsTo(Item::class);
    }
}
