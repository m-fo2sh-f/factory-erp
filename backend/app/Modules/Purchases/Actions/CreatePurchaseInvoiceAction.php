<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Actions;

use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Contracts\PaymentRecorderInterface;
use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Purchases\Services\PurchaseDiscountAllocator;
use App\Modules\Purchases\Services\PurchaseInvoiceLinePreparer;
use App\Modules\Purchases\Services\PurchaseInvoiceWriter;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Auth\RoleResolver;
use App\Support\Math\DecimalMath;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CreatePurchaseInvoiceAction
{
    public function __construct(
        private readonly PurchaseInvoiceLinePreparer $linePreparer,
        private readonly PurchaseDiscountAllocator $discountAllocator,
        private readonly PurchaseInvoiceWriter $writer,
        private readonly StockLotReceiverInterface $stockReceiver,
        private readonly PartyLedgerInterface $partyLedger,
        private readonly PaymentRecorderInterface $paymentRecorder,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function execute(array $data, int $userId): PurchaseInvoice
    {
        return DB::transaction(function () use ($data, $userId): PurchaseInvoice {
            $partyId = (int) $data['party_id'];
            $invoiceDate = (string) $data['invoice_date'];
            $discount = DecimalMath::money((string) ($data['discount'] ?? '0.00'));
            $paidAmount = DecimalMath::money((string) ($data['paid_amount'] ?? '0.00'));
            $paymentMethod = (string) ($data['payment_method'] ?? 'cash');
            $chequeAmount = DecimalMath::money((string) ($data['cheque_amount'] ?? '0.00'));
            $chequeNumber = StringNormalizer::nullableTrim($data['cheque_number'] ?? null);
            $chequeDueDate = isset($data['cheque_due_date']) && trim((string) $data['cheque_due_date']) !== ''
                ? trim((string) $data['cheque_due_date'])
                : null;
            $supplierRef = StringNormalizer::nullableTrim($data['supplier_invoice_ref'] ?? null);

            DatePolicyGuard::assertAllowed($invoiceDate, 'invoice_date');
            $actorRole = RoleResolver::forUserId($userId);
            if ($actorRole === 'none') {
                throw ValidationException::withMessages(['auth' => ['صلاحية الحساب غير صالحة لتنفيذ فاتورة الشراء']]);
            }
            if (DecimalMath::isPositive($discount) && $actorRole !== 'owner') {
                throw ValidationException::withMessages(['discount' => ['تسجيل خصم على فاتورة الشراء مسموح لصاحب المصنع فقط']]);
            }

            // Lock ordering step 1: parties
            $party = Party::query()->where('id', $partyId)->lockForUpdate()->first();
            if ($party === null || $party->type !== 'supplier') {
                throw ValidationException::withMessages([
                    'party_id' => ['المورد المحدد غير موجود'],
                ]);
            }
            if (! $party->is_active) {
                throw ValidationException::withMessages([
                    'party_id' => ['هذا المورد موقوف حالياً ولا يمكن إصدار فاتورة جديدة له'],
                ]);
            }

            $previousBalance = DecimalMath::money((string) $party->current_balance);

            // Lock ordering step 2: items ascending inside linePreparer
            $prepared = $this->linePreparer->prepareAndLock(array_values((array) $data['items']), $actorRole);
            $invoiceSubtotal = $prepared['invoice_subtotal'];

            if (DecimalMath::gt($discount, $invoiceSubtotal)) {
                throw ValidationException::withMessages([
                    'discount' => ['الخصم لا يمكن أن يتجاوز إجمالي الفاتورة'],
                ]);
            }

            $totalAmount = DecimalMath::subMoney($invoiceSubtotal, $discount);
            if (! DecimalMath::isPositive($totalAmount)) {
                throw ValidationException::withMessages([
                    'items' => ['صافي الفاتورة يجب أن يكون أكبر من صفر'],
                ]);
            }
            if (DecimalMath::gt($paidAmount, $totalAmount)) {
                throw ValidationException::withMessages([
                    'paid_amount' => ['المبلغ المدفوع لا يمكن أن يزيد عن صافي الفاتورة — سجل الزيادة كدفعة مستقلة'],
                ]);
            }
            if (DecimalMath::isPositive($chequeAmount)) {
                if ($chequeDueDate === null) {
                    throw ValidationException::withMessages([
                        'cheque_due_date' => ['يرجى تحديد تاريخ استحقاق الشيك الآجل'],
                    ]);
                }
                $paidPlusCheque = DecimalMath::addMoney($paidAmount, $chequeAmount);
                if (DecimalMath::gt($paidPlusCheque, $totalAmount)) {
                    throw ValidationException::withMessages([
                        'cheque_amount' => ['مجموع المدفوع الفوري والشيك الآجل لا يمكن أن يزيد عن صافي الفاتورة'],
                    ]);
                }
            }

            $effectiveLineCosts = $this->discountAllocator->allocateNetLineCosts(
                $prepared['subtotals'],
                $invoiceSubtotal,
                $discount,
            );

            $written = $this->writer->create([
                'supplier_invoice_ref' => $supplierRef,
                'party_id' => $party->id,
                'invoice_date' => $invoiceDate,
                'subtotal' => $invoiceSubtotal,
                'discount' => $discount,
                'total_amount' => $totalAmount,
                'paid_amount' => $paidAmount,
                'previous_balance_snapshot' => $previousBalance,
                'status' => 'posted',
                'notes' => StringNormalizer::nullableTrim($data['notes'] ?? null),
                'created_by' => $userId,
            ], $prepared['lines']);

            $invoice = $written['invoice'];
            foreach ($prepared['overrides'] as $override) {
                AuditLogger::log(
                    action: 'purchase_invoice.override',
                    entityType: 'purchase_invoice',
                    entityId: $invoice->id,
                    userId: $userId,
                    reason: $override['reason'],
                    after: ['item_id' => $override['item_id'], ...$override['after']],
                );
            }
            foreach ($written['items'] as $idx => $invoiceItem) {
                $unitCost = DecimalMath::costPerUnit($effectiveLineCosts[$idx], (string) $invoiceItem->quantity);

                $this->stockReceiver->receiveLot(
                    itemId: (int) $invoiceItem->item_id,
                    partyId: $party->id,
                    sourceType: 'purchase',
                    sourceId: $invoiceItem->id,
                    quantity: (string) $invoiceItem->quantity,
                    unitCost: $unitCost,
                    receivedDate: $invoiceDate,
                    referenceType: 'purchase_invoice',
                    referenceId: $invoice->id,
                    createdBy: $userId,
                    rollsCount: $invoiceItem->rolls_count,
                    notes: $supplierRef !== null
                        ? "فاتورة شراء {$invoice->invoice_number} (فاتورة المورد: {$supplierRef})"
                        : "فاتورة شراء {$invoice->invoice_number}",
                );
            }

            $this->partyLedger->appendEntry(
                partyId: $party->id,
                entryType: 'invoice',
                transactionDate: $invoiceDate,
                addition: $totalAmount,
                deduction: '0.00',
                description: $supplierRef !== null
                    ? "فاتورة شراء {$invoice->invoice_number} — فاتورة المورد {$supplierRef}"
                    : "فاتورة شراء {$invoice->invoice_number}",
                referenceType: 'purchase_invoice',
                referenceId: $invoice->id,
                createdBy: $userId,
            );

            if (DecimalMath::isPositive($paidAmount)) {
                $this->paymentRecorder->recordClearedPayment(
                    partyId: $party->id,
                    direction: 'out',
                    method: $paymentMethod,
                    amount: $paidAmount,
                    paymentDate: $invoiceDate,
                    ledgerDescription: "مدفوع مع فاتورة شراء {$invoice->invoice_number}",
                    ledgerSide: 'deduction',
                    createdBy: $userId,
                    referenceType: 'purchase_invoice',
                    referenceId: $invoice->id,
                );
            }

            if (DecimalMath::isPositive($chequeAmount) && $chequeDueDate !== null) {
                $this->paymentRecorder->recordPendingCheque(
                    partyId: $party->id,
                    direction: 'out',
                    amount: $chequeAmount,
                    paymentDate: $invoiceDate,
                    dueDate: $chequeDueDate,
                    createdBy: $userId,
                    chequeNumber: $chequeNumber,
                    referenceType: 'purchase_invoice',
                    referenceId: $invoice->id,
                    notes: "شيك آجل مع فاتورة شراء {$invoice->invoice_number}",
                );
            }

            return $invoice->load(['supplier:id,name,phone', 'items.item:id,code,name,unit,type']);
        });
    }
}
