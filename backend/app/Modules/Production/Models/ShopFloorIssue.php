<?php

declare(strict_types=1);

namespace App\Modules\Production\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ShopFloorIssue extends Model
{
    protected $fillable = [
        'issue_number',
        'issue_date',
        'status',
        'cancelled_at',
        'notes',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'issue_date' => 'date:Y-m-d',
        ];
    }

    /**
     * @return HasMany<ShopFloorIssueItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(ShopFloorIssueItem::class);
    }
}
