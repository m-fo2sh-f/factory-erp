<?php

declare(strict_types=1);

namespace App\Modules\Production\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Production\Models\ShopFloorIssue;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CancelShopFloorIssueAction
{
    public function __construct(
        private readonly StockLotIssuerInterface $stockIssuer,
    ) {}

    public function execute(int $issueId, int $userId): ShopFloorIssue
    {
        return DB::transaction(function () use ($issueId, $userId): ShopFloorIssue {
            $issue = ShopFloorIssue::query()->where('id', $issueId)->lockForUpdate()->firstOrFail();
            $today = now()->toDateString();
            DatePolicyGuard::assertPeriodOpenForCancel($issue->issue_date->format('Y-m-d'), 'issue');
            DatePolicyGuard::assertAllowed($today, 'issue');
            if ($issue->status === 'cancelled') {
                throw ValidationException::withMessages([
                    'issue' => ['تم إلغاء إذن الصرف هذا مسبقاً'],
                ]);
            }

            $lines = $issue->items()->orderBy('id')->get();
            $itemIds = $lines->pluck('item_id')->unique()->sort()->values()->all();
            if ($itemIds !== []) {
                Item::query()->whereIn('id', $itemIds)->orderBy('id')->lockForUpdate()->get();
            }

            foreach ($lines as $line) {
                $this->stockIssuer->restoreAllocatedLots(
                    itemId: (int) $line->item_id,
                    allocatableType: 'shop_floor_issue_item',
                    allocatableId: $line->id,
                    referenceType: 'shop_floor_issue_cancel',
                    referenceId: $issue->id,
                    createdBy: $userId,
                    notes: "إلغاء صرف الصالة {$issue->issue_number}",
                );
            }

            $issue->update(['status' => 'cancelled', 'cancelled_at' => $today]);

            AuditLogger::log(
                action: 'shop_floor_issue.cancelled',
                entityType: 'shop_floor_issue',
                entityId: $issue->id,
                userId: $userId,
                reason: "إلغاء صرف الصالة {$issue->issue_number}",
            );

            return $issue->load('items.item:id,code,name,unit,type');
        });
    }
}
