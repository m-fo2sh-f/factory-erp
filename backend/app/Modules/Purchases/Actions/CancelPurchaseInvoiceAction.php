<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Contracts\PaymentRecorderInterface;
use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Returns\Models\ReturnDocument;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CancelPurchaseInvoiceAction
{
    public function __construct(
        private readonly StockLotReceiverInterface $stockReceiver,
        private readonly PartyLedgerInterface $partyLedger,
        private readonly PaymentRecorderInterface $paymentRecorder,
    ) {}

    public function execute(int $invoiceId, int $userId): PurchaseInvoice
    {
        return DB::transaction(function () use ($invoiceId, $userId): PurchaseInvoice {
            $invoice = PurchaseInvoice::query()
                ->where('id', $invoiceId)
                ->lockForUpdate()
                ->firstOrFail();

            if ($invoice->status === 'cancelled') {
                throw ValidationException::withMessages([
                    'invoice' => ['تم إلغاء هذه الفاتورة مسبقاً'],
                ]);
            }

            $hasActiveReturn = ReturnDocument::query()
                ->where('type', 'purchase_return')
                ->where('status', 'posted')
                ->where('original_invoice_id', $invoice->id)
                ->exists();
            if ($hasActiveReturn) {
                throw ValidationException::withMessages([
                    'invoice' => ['لا يمكن إلغاء هذه الفاتورة لوجود مرتجع مشتريات نشط مرتبط بها — ألغِ المرتجع أولاً'],
                ]);
            }

            $lines = $invoice->items()->orderBy('id')->get();

            // Deterministic lock ordering: party -> items ASC -> stock_lots (inside StockLedgerService).
            Party::query()->where('id', $invoice->party_id)->lockForUpdate()->firstOrFail();

            $itemIds = $lines->pluck('item_id')->unique()->sort()->values()->all();
            if ($itemIds !== []) {
                Item::query()->whereIn('id', $itemIds)->orderBy('id')->lockForUpdate()->get();
            }

            foreach ($lines as $line) {
                $this->stockReceiver->reverseReceivedLot(
                    sourceType: 'purchase',
                    sourceId: $line->id,
                    referenceType: 'purchase_invoice_cancel',
                    referenceId: $invoice->id,
                    createdBy: $userId,
                    notes: "إلغاء فاتورة شراء {$invoice->invoice_number}",
                );
            }

            $today = now()->toDateString();
            DatePolicyGuard::assertPeriodOpenForCancel($invoice->invoice_date->format('Y-m-d'), 'invoice');
            DatePolicyGuard::assertAllowed($today, 'invoice');

            $this->partyLedger->appendEntry(
                partyId: (int) $invoice->party_id,
                entryType: 'reversal',
                transactionDate: $today,
                addition: '0.00',
                deduction: DecimalMath::money((string) $invoice->total_amount),
                description: "إلغاء فاتورة شراء {$invoice->invoice_number}",
                referenceType: 'purchase_invoice',
                referenceId: $invoice->id,
                createdBy: $userId,
            );

            $this->paymentRecorder->cancelLinkedClearedPayments(
                referenceType: 'purchase_invoice',
                referenceId: $invoice->id,
                transactionDate: $today,
                descriptionPrefix: "عكس دفعة فاتورة شراء ملغاة {$invoice->invoice_number}",
                createdBy: $userId,
                originalWasAddition: false,
            );

            $invoice->update(['status' => 'cancelled', 'cancelled_at' => $today]);

            AuditLogger::log(
                action: 'purchase_invoice.cancelled',
                entityType: 'purchase_invoice',
                entityId: $invoice->id,
                userId: $userId,
                reason: "إلغاء فاتورة شراء {$invoice->invoice_number}",
                after: ['invoice_number' => $invoice->invoice_number, 'total_amount' => (string) $invoice->total_amount],
            );

            return $invoice->load(['supplier:id,name,phone', 'items.item:id,code,name,unit,type']);
        });
    }
}
