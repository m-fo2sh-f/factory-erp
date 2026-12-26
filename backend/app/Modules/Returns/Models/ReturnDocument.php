<?php

declare(strict_types=1);

namespace App\Modules\Returns\Models;

use App\Modules\Parties\Models\Party;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ReturnDocument extends Model
{
    protected $table = 'returns';

    protected $fillable = [
        'return_number',
        'type',
        'party_id',
        'original_invoice_id',
        'return_date',
        'total_amount',
        'refunded_amount',
        'status',
        'cancelled_at',
        'is_legacy',
        'legacy_reason',
        'notes',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'return_date' => 'date:Y-m-d',
            'total_amount' => 'decimal:2',
            'refunded_amount' => 'decimal:2',
            'is_legacy' => 'boolean',
        ];
    }

    /**
     * @return BelongsTo<Party, $this>
     */
    public function party(): BelongsTo
    {
        return $this->belongsTo(Party::class);
    }

    /**
     * @return HasMany<ReturnItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(ReturnItem::class, 'return_id');
    }
}
