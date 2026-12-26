<?php

declare(strict_types=1);

namespace App\Modules\Payments\Models;

use App\Modules\Auth\Models\User;
use App\Modules\Parties\Models\Party;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Payment extends Model
{
    protected $fillable = [
        'payment_number',
        'party_id',
        'direction',
        'kind',
        'method',
        'amount',
        'cheque_number',
        'due_date',
        'status',
        'cancelled_at',
        'payment_date',
        'cleared_at',
        'reference_type',
        'reference_id',
        'notes',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'due_date' => 'date:Y-m-d',
            'cancelled_at' => 'date:Y-m-d',
            'payment_date' => 'date:Y-m-d',
            'cleared_at' => 'datetime',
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
     * @return BelongsTo<User, $this>
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
