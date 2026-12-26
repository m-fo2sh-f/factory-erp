<?php

declare(strict_types=1);

namespace App\Modules\Returns\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Inventory\Models\DamagedStockLot;
use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Contracts\PaymentRecorderInterface;
use App\Modules\Returns\Models\ReturnDocument;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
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
            $today = now()->toDateString();
            DatePolicyGuard::assertPeriodOpenForCancel($doc->return_date->format('Y-m-d'), 'return');
            DatePolicyGuard::assertAllowed($today, 'return');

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
                        $damagedLot = DamagedStockLot::query()
                            ->where('return_item_id', $line->id)
                            ->lockForUpdate()
                            ->first();
                        if ($damagedLot === null) {
                            throw ValidationException::withMessages([
                                'return' => ['لا يمكن إلغاء مرتجع تالف تاريخي غير مرتبط بدفعة توالف (damaged_stock_lot) — استخدم تسوية جرد موثقة بدلاً من الإلغاء'],
                            ]);
                        }
                        if (DecimalMath::lt((string) $damagedLot->remaining_qty, (string) $damagedLot->initial_qty)) {
                            throw ValidationException::withMessages([
                                'return' => ['لا يمكن إلغاء مرتجع تالف بعد بيع أو إعدام جزء من دفعته'],
                            ]);
                        }
                        $damagedLot->update(['remaining_qty' => '0.000']);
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
                        requireAllocations: true,
                    );
                }
            }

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

            $doc->update(['status' => 'cancelled', 'cancelled_at' => $today]);

            AuditLogger::log(
                action: 'return.cancelled',
                entityType: 'return',
                entityId: $doc->id,
                userId: $userId,
                after: ['return_number' => $doc->return_number, 'total_amount' => (string) $doc->total_amount],
            );

            return $doc->load(['party:id,name,type', 'items.item:id,code,name,unit']);
        });
    }
}
