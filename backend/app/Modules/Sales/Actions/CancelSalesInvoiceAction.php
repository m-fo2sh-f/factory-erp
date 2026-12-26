<?php

declare(strict_types=1);

namespace App\Modules\Sales\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Inventory\Services\DamagedLotLedgerService;
use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Contracts\PaymentRecorderInterface;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Sales\Models\SalesInvoice;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CancelSalesInvoiceAction
{
    public function __construct(
        private readonly StockLotIssuerInterface $stockIssuer,
        private readonly StockBucketServiceInterface $stockBuckets,
        private readonly DamagedLotLedgerService $damagedLots,
        private readonly PartyLedgerInterface $partyLedger,
        private readonly PaymentRecorderInterface $paymentRecorder,
    ) {}

    public function execute(int $invoiceId, int $userId): SalesInvoice
    {
        return DB::transaction(function () use ($invoiceId, $userId): SalesInvoice {
            $invoice = SalesInvoice::query()->where('id', $invoiceId)->lockForUpdate()->firstOrFail();
            if ($invoice->status === 'cancelled') {
                throw ValidationException::withMessages(['invoice' => ['تم إلغاء هذه الفاتورة مسبقاً']]);
            }

            $hasActiveReturn = ReturnDocument::query()
                ->where('type', 'sales_return')
                ->where('status', 'posted')
                ->where('original_invoice_id', $invoice->id)
                ->exists();
            if ($hasActiveReturn) {
                throw ValidationException::withMessages([
                    'invoice' => ['لا يمكن إلغاء هذه الفاتورة لوجود مرتجع نشط مرتبط بها — ألغِ المرتجع أولاً'],
                ]);
            }

            $lines = $invoice->items()->orderBy('id')->get();
            Party::query()->where('id', $invoice->party_id)->lockForUpdate()->firstOrFail();

            $itemIds = $lines->pluck('item_id')->unique()->sort()->values()->all();
            if ($itemIds !== []) {
                Item::query()->whereIn('id', $itemIds)->orderBy('id')->lockForUpdate()->get();
            }

            foreach ($lines as $line) {
                if ($line->stock_bucket === 'normal') {
                    $this->stockIssuer->restoreAllocatedLots(
                        itemId: (int) $line->item_id,
                        allocatableType: 'sales_invoice_item',
                        allocatableId: $line->id,
                        referenceType: 'sales_invoice_cancel',
                        referenceId: $invoice->id,
                        createdBy: $userId,
                        notes: "إلغاء فاتورة بيع {$invoice->invoice_number}",
                    );
                } else {
                    $this->damagedLots->restoreOnCancel(
                        itemId: (int) $line->item_id,
                        sourceType: 'sales_invoice_cancel',
                        sourceId: $invoice->id,
                        quantity: (string) $line->quantity,
                        unitCost: '0.0000',
                        receivedDate: now()->toDateString(),
                        notes: "إلغاء بيع فرز تاني فاتورة {$invoice->invoice_number}",
                    );
                    $this->stockBuckets->receiveDamaged(
                        itemId: (int) $line->item_id,
                        quantity: (string) $line->quantity,
                        unitCost: '0.0000',
                        referenceType: 'sales_invoice_cancel',
                        referenceId: $invoice->id,
                        createdBy: $userId,
                        notes: "إلغاء بيع فرز تاني فاتورة {$invoice->invoice_number}",
                    );
                }
            }

            $today = now()->toDateString();
            DatePolicyGuard::assertPeriodOpenForCancel($today, 'invoice');

            $this->partyLedger->appendEntry(
                partyId: (int) $invoice->party_id,
                entryType: 'reversal',
                transactionDate: $today,
                addition: '0.00',
                deduction: DecimalMath::money((string) $invoice->total_amount),
                description: "إلغاء فاتورة بيع {$invoice->invoice_number}",
                referenceType: 'sales_invoice',
                referenceId: $invoice->id,
                createdBy: $userId,
            );

            $this->paymentRecorder->cancelLinkedClearedPayments(
                referenceType: 'sales_invoice',
                referenceId: $invoice->id,
                transactionDate: $today,
                descriptionPrefix: "عكس تحصيل فاتورة بيع ملغاة {$invoice->invoice_number}",
                createdBy: $userId,
                originalWasAddition: false,
            );

            $invoice->update(['status' => 'cancelled']);

            AuditLogger::log(
                action: 'sales_invoice.cancelled',
                entityType: 'sales_invoice',
                entityId: $invoice->id,
                userId: $userId,
                reason: "إلغاء فاتورة بيع {$invoice->invoice_number}",
                after: ['invoice_number' => $invoice->invoice_number, 'total_amount' => (string) $invoice->total_amount],
            );

            return $invoice->load(['trader:id,name,phone', 'items.item:id,code,name,unit']);
        });
    }
}
