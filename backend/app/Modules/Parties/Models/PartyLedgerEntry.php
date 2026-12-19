<?php

declare(strict_types=1);

namespace App\Modules\Parties\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'party_id',
    'transaction_date',
    'entry_type',
    'reference_type',
    'reference_id',
    'addition',
    'deduction',
    'balance_after',
    'description',
    'created_by',
    'created_at',
])]
class PartyLedgerEntry extends Model
{
    public $timestamps = false;

    protected $table = 'party_ledger';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'transaction_date' => 'date:Y-m-d',
            'addition' => 'decimal:2',
            'deduction' => 'decimal:2',
            'balance_after' => 'decimal:2',
            'created_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Party, $this>
     */
    public function party(): BelongsTo
    {
        return $this->belongsTo(Party::class, 'party_id');
    }
}
