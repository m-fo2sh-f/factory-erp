<?php

declare(strict_types=1);

namespace App\Modules\Returns\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Contracts\PaymentRecorderInterface;
use App\Modules\Returns\Models\ReturnDocument;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CancelReturnAction
{
    public function __construct(
        private readonly StockLotReceiverInterface $stockReceiver,
        private readonly StockLotIssuerInterface $stockIssuer,
        private readonly StockBucketServiceInterface $stockBuckets,
        private readonly PartyLedgerInterface $partyLedger,
        private readonly PaymentRecorderInterface $paymentRecorder,
    ) {}

    public function execute(int $returnId, int $userId): ReturnDocument
    {
        return DB::transaction(function () use ($returnId, $userId): ReturnDocument {
            $doc = ReturnDocument::query()->where('id', $returnId)->lockForUpdate()->firstOrFail();
            if ($doc->status === 'cancelled') {
                throw ValidationException::withMessages(['return' => ['تم إلغاء هذا المرتجع مسبقاً']]);
            }

            $lines = $doc->items()->orderBy('id')->get();
            Party::query()->where('id', $doc->party_id)->lockForUpdate()->firstOrFail();

            $itemIds = $lines->pluck('item_id')->unique()->sort()->values()->all();
            if ($itemIds !== []) {
                Item::query()->whereIn('id', $itemIds)->orderBy('id')->lockForUpdate()->get();
            }

            foreach ($lines as $line) {
                if ($doc->type === 'sales_return') {
                    if ($line->condition === 'good') {
                        $this->stockReceiver->reverseReceivedLot(
                            sourceType: 'sales_return',
                            sourceId: $line->id,
                            referenceType: 'return_cancel',
                            referenceId: $doc->id,
                            createdBy: $userId,
                            notes: "إلغاء مرتجع سليم {$doc->return_number}",
                        );
                    } else {
                        $this->stockBuckets->issueDamaged(
                            itemId: (int) $line->item_id,
                            quantity: (string) $line->quantity,
                            unitCost: DecimalMath::cost((string) ($line->unit_cost ?? '0')),
                            referenceType: 'return_cancel',
                            referenceId: $doc->id,
                            createdBy: $userId,
                            notes: "إلغاء مرتجع تالف {$doc->return_number}",
                        );
                    }
                } else {
                    $this->stockIssuer->restoreAllocatedLots(
                        itemId: (int) $line->item_id,
                        allocatableType: 'return_item',
                        allocatableId: $line->id,
                        referenceType: 'return_cancel',
                        referenceId: $doc->id,
                        createdBy: $userId,
                        notes: "إلغاء مرتجع مورد {$doc->return_number}",
                    );
                }
            }

            $today = now()->toDateString();

            $this->partyLedger->appendEntry(
                partyId: (int) $doc->party_id,
                entryType: 'reversal',
                transactionDate: $today,
                addition: DecimalMath::money((string) $doc->total_amount),
                deduction: '0.00',
                description: "إلغاء مرتجع {$doc->return_number}",
                referenceType: 'return',
                referenceId: $doc->id,
                createdBy: $userId,
            );

            $this->paymentRecorder->cancelLinkedClearedPayments(
                referenceType: 'return',
                referenceId: $doc->id,
                transactionDate: $today,
                descriptionPrefix: "عكس رد نقدي لمرتجع ملغي {$doc->return_number}",
                createdBy: $userId,
                originalWasAddition: true,
            );

            $doc->update(['status' => 'cancelled']);

            return $doc->load(['party:id,name,type', 'items.item:id,code,name,unit']);
        });
    }
}
