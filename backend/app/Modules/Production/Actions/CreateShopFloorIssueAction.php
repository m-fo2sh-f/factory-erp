<?php

declare(strict_types=1);

namespace App\Modules\Production\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Production\Models\ShopFloorIssue;
use App\Modules\Production\Models\ShopFloorIssueItem;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Auth\RoleResolver;
use App\Support\Math\DecimalMath;
use App\Support\Sequences\NumberSequenceInterface;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CreateShopFloorIssueAction
{
    public function __construct(
        private readonly NumberSequenceInterface $sequences,
        private readonly StockLotIssuerInterface $stockIssuer,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function execute(array $data, int $userId): ShopFloorIssue
    {
        return DB::transaction(function () use ($data, $userId): ShopFloorIssue {
            $issueDate = (string) $data['issue_date'];
            $rawItems = array_values((array) $data['items']);

            DatePolicyGuard::assertAllowed($issueDate, 'issue_date');
            $hasPreferredLot = collect($rawItems)->contains(static fn (array $m): bool => isset($m['preferred_lot_id']) && (int) $m['preferred_lot_id'] > 0);
            if ($hasPreferredLot && ! RoleResolver::isOwner($userId)) {
                throw ValidationException::withMessages([
                    'items' => ['اختيار دفعة محددة بدلاً من FIFO مسموح لصاحب المصنع فقط'],
                ]);
            }

            $itemIds = array_values(array_unique(array_map(
                static fn (array $line): int => (int) $line['item_id'],
                $rawItems,
            )));
            sort($itemIds);

            $lockedItems = Item::query()
                ->whereIn('id', $itemIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            foreach ($rawItems as $idx => $line) {
                /** @var Item|null $item */
                $item = $lockedItems->get((int) $line['item_id']);
                if ($item === null || ! in_array($item->type, ['fabric', 'supply'], true)) {
                    throw ValidationException::withMessages([
                        "items.{$idx}.item_id" => ['إذن الصرف للصالة مخصص للخيوط والمستلزمات والخامات فقط'],
                    ]);
                }
                if (! $item->is_active) {
                    throw ValidationException::withMessages([
                        "items.{$idx}.item_id" => ["الصنف ({$item->name}) موقوف حالياً"],
                    ]);
                }
                if (! DecimalMath::isPositive((string) $line['quantity'])) {
                    throw ValidationException::withMessages([
                        "items.{$idx}.quantity" => ['الكمية المصروفة يجب أن تكون أكبر من صفر'],
                    ]);
                }
            }

            $issueNumber = $this->sequences->next('shop_floor_issue', 'ISS', 6);
            $issue = ShopFloorIssue::query()->create([
                'issue_number' => $issueNumber,
                'issue_date' => $issueDate,
                'status' => 'posted',
                'notes' => StringNormalizer::nullableTrim($data['notes'] ?? null),
                'created_by' => $userId,
            ]);

            foreach ($rawItems as $line) {
                $qty = DecimalMath::qty((string) $line['quantity']);
                $preferredLotId = isset($line['preferred_lot_id']) ? (int) $line['preferred_lot_id'] : null;

                $issueItem = ShopFloorIssueItem::query()->create([
                    'shop_floor_issue_id' => $issue->id,
                    'item_id' => (int) $line['item_id'],
                    'quantity' => $qty,
                    'total_cost' => '0.00',
                    'preferred_lot_id' => $preferredLotId,
                ]);

                $issued = $this->stockIssuer->issueFromLots(
                    itemId: (int) $line['item_id'],
                    quantity: $qty,
                    allocatableType: 'shop_floor_issue_item',
                    allocatableId: $issueItem->id,
                    referenceType: 'shop_floor_issue',
                    referenceId: $issue->id,
                    createdBy: $userId,
                    preferredLotId: $preferredLotId,
                    notes: "صرف مجمّع للصالة {$issueNumber}",
                );

                $issueItem->update(['total_cost' => $issued['total_cost']]);
            }

            return $issue->load('items.item:id,code,name,unit,type');
        });
    }
}
