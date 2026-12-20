<?php

declare(strict_types=1);

namespace App\Modules\Sales\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Contracts\PaymentRecorderInterface;
use App\Modules\Sales\Models\SalesInvoice;
use App\Modules\Sales\Models\SalesInvoiceItem;
use App\Support\Math\DecimalMath;
use App\Support\Sequences\NumberSequenceInterface;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CreateSalesInvoiceAction
{
    public function __construct(
        private readonly NumberSequenceInterface $sequences,
        private readonly StockLotIssuerInterface $stockIssuer,
        private readonly StockBucketServiceInterface $stockBuckets,
        private readonly PartyLedgerInterface $partyLedger,
        private readonly PaymentRecorderInterface $paymentRecorder,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function execute(array $data, int $userId): SalesInvoice
    {
        return DB::transaction(function () use ($data, $userId): SalesInvoice {
            $partyId = (int) $data['party_id'];
            $invoiceDate = (string) $data['invoice_date'];
            $packagesCount = isset($data['packages_count']) ? (int) $data['packages_count'] : null;
            $discount = DecimalMath::money((string) ($data['discount'] ?? '0.00'));
            $paidAmount = DecimalMath::money((string) ($data['paid_amount'] ?? '0.00'));
            $paymentMethod = (string) ($data['payment_method'] ?? 'cash');
            $rawLines = array_values((array) $data['items']);

            // Lock ordering step 1: parties
            $party = Party::query()->where('id', $partyId)->lockForUpdate()->first();
            if ($party === null || $party->type !== 'trader') {
                throw ValidationException::withMessages(['party_id' => ['التاجر المحدد غير موجود']]);
            }
            if (! $party->is_active) {
                throw ValidationException::withMessages(['party_id' => ['هذا التاجر موقوف حالياً ولا يمكن إصدار فاتورة له']]);
            }

            $previousBalance = DecimalMath::money((string) $party->current_balance);

            // Lock ordering step 2: items ascending
            $itemIds = array_values(array_unique(array_map(
                static fn (array $line): int => (int) $line['item_id'],
                $rawLines,
            )));
            sort($itemIds);

            $lockedItems = Item::query()
                ->whereIn('id', $itemIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $preparedLines = [];
            $lineSubtotals = [];

            foreach ($rawLines as $idx => $line) {
                /** @var Item|null $item */
                $item = $lockedItems->get((int) $line['item_id']);
                if ($item === null) {
                    throw ValidationException::withMessages(["items.{$idx}.item_id" => ['الموديل المحدد غير موجود']]);
                }
                if (! $item->is_active) {
                    throw ValidationException::withMessages(["items.{$idx}.item_id" => ["الصنف ({$item->name}) موقوف حالياً"]]);
                }
                if ($item->type !== 'finished') {
                    throw ValidationException::withMessages([
                        "items.{$idx}.item_id" => ['فواتير التجار مخصصة للمنتجات التامة فقط'],
                    ]);
                }

                $qty = DecimalMath::qty((string) $line['quantity']);
                if (! DecimalMath::isPositive($qty)) {
                    throw ValidationException::withMessages(["items.{$idx}.quantity" => ['الكمية يجب أن تكون أكبر من صفر']]);
                }

                $unitPrice = DecimalMath::money((string) $line['unit_price']);
                $lineSubtotal = DecimalMath::mulMoney($qty, $unitPrice);

                $preparedLines[] = [
                    'item_id' => $item->id,
                    'stock_bucket' => (string) ($line['stock_bucket'] ?? 'normal'),
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'subtotal' => $lineSubtotal,
                ];
                $lineSubtotals[] = $lineSubtotal;
            }

            $invoiceSubtotal = DecimalMath::sumMoney($lineSubtotals);
            if (DecimalMath::gt($discount, $invoiceSubtotal)) {
                throw ValidationException::withMessages(['discount' => ['الخصم لا يمكن أن يتجاوز إجمالي الفاتورة']]);
            }
            $totalAmount = DecimalMath::subMoney($invoiceSubtotal, $discount);
            if (! DecimalMath::isPositive($totalAmount)) {
                throw ValidationException::withMessages(['items' => ['صافي الفاتورة يجب أن يكون أكبر من صفر']]);
            }
            if (DecimalMath::gt($paidAmount, $totalAmount)) {
                throw ValidationException::withMessages([
                    'paid_amount' => ['المبلغ المدفوع لا يمكن أن يزيد عن صافي الفاتورة — سجل الزيادة كدفعة مستقلة'],
                ]);
            }

            $invoiceNumber = $this->sequences->next('sales_invoice', '', 6, '');
            $invoice = SalesInvoice::query()->create([
                'invoice_number' => $invoiceNumber,
                'party_id' => $party->id,
                'invoice_date' => $invoiceDate,
                'packages_count' => $packagesCount,
                'subtotal' => $invoiceSubtotal,
                'discount' => $discount,
                'total_amount' => $totalAmount,
                'paid_amount' => $paidAmount,
                'previous_balance_snapshot' => $previousBalance,
                'total_cogs' => '0.00',
                'status' => 'posted',
                'notes' => StringNormalizer::nullableTrim($data['notes'] ?? null),
                'created_by' => $userId,
            ]);

            $cogsParts = [];
            foreach ($preparedLines as $prepared) {
                $lineRecord = SalesInvoiceItem::query()->create([
                    'sales_invoice_id' => $invoice->id,
                    ...$prepared,
                    'cogs_amount' => '0.00',
                ]);

                if ($prepared['stock_bucket'] === 'normal') {
                    $issued = $this->stockIssuer->issueFromLots(
                        itemId: $prepared['item_id'],
                        quantity: $prepared['quantity'],
                        allocatableType: 'sales_invoice_item',
                        allocatableId: $lineRecord->id,
                        referenceType: 'sales_invoice',
                        referenceId: $invoice->id,
                        createdBy: $userId,
                        notes: "فاتورة بيع {$invoiceNumber}",
                    );
                    $lineCogs = $issued['total_cost'];
                } else {
                    $this->stockBuckets->issueDamaged(
                        itemId: $prepared['item_id'],
                        quantity: $prepared['quantity'],
                        unitCost: '0.0000',
                        referenceType: 'sales_invoice',
                        referenceId: $invoice->id,
                        createdBy: $userId,
                        notes: "بيع فرز تاني فاتورة {$invoiceNumber}",
                    );
                    $lineCogs = '0.00';
                }

                $lineRecord->update(['cogs_amount' => $lineCogs]);
                $cogsParts[] = $lineCogs;
            }

            $invoice->update(['total_cogs' => DecimalMath::sumMoney($cogsParts)]);

            $this->partyLedger->appendEntry(
                partyId: $party->id,
                entryType: 'invoice',
                transactionDate: $invoiceDate,
                addition: $totalAmount,
                deduction: '0.00',
                description: "فاتورة بيع {$invoiceNumber}",
                referenceType: 'sales_invoice',
                referenceId: $invoice->id,
                createdBy: $userId,
            );

            if (DecimalMath::isPositive($paidAmount)) {
                $this->paymentRecorder->recordClearedPayment(
                    partyId: $party->id,
                    direction: 'in',
                    method: $paymentMethod,
                    amount: $paidAmount,
                    paymentDate: $invoiceDate,
                    ledgerDescription: "مدفوع مع فاتورة بيع {$invoiceNumber}",
                    ledgerSide: 'deduction',
                    createdBy: $userId,
                    referenceType: 'sales_invoice',
                    referenceId: $invoice->id,
                );
            }

            return $invoice->load(['trader:id,name,phone', 'items.item:id,code,name,unit']);
        });
    }
}
