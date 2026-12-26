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
use App\Modules\Sales\Models\SalesInvoice;
use App\Modules\Sales\Models\SalesInvoiceItem;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Auth\RoleResolver;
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
        private readonly DamagedLotLedgerService $damagedLots,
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
            $chequeAmount = DecimalMath::money((string) ($data['cheque_amount'] ?? '0.00'));
            $chequeNumber = StringNormalizer::nullableTrim($data['cheque_number'] ?? null);
            $chequeDueDate = isset($data['cheque_due_date']) && trim((string) $data['cheque_due_date']) !== ''
                ? trim((string) $data['cheque_due_date'])
                : null;
            $rawLines = array_values((array) $data['items']);

            DatePolicyGuard::assertAllowed($invoiceDate, 'invoice_date');
            $actorRole = RoleResolver::forUserId($userId);
            if ($actorRole === 'none') {
                throw ValidationException::withMessages(['auth' => ['صلاحية الحساب غير صالحة لتنفيذ فاتورة البيع']]);
            }
            if (DecimalMath::isPositive($discount) && $actorRole !== 'owner') {
                throw ValidationException::withMessages(['discount' => ['تسجيل خصم على فاتورة البيع مسموح لصاحب المصنع فقط']]);
            }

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
            $seenBuckets = [];
            $priceOverrides = [];

            foreach ($rawLines as $idx => $line) {
                $lineBucket = (string) ($line['stock_bucket'] ?? 'normal');
                $bucketKey = ((int) $line['item_id']).':'.$lineBucket;
                if (isset($seenBuckets[$bucketKey])) {
                    throw ValidationException::withMessages([
                        "items.{$idx}.item_id" => ['هذا الصنف مكرر في نفس الفاتورة بنفس الحالة — اجمع الكمية في سطر واحد'],
                    ]);
                }
                $seenBuckets[$bucketKey] = true;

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

                $quotedPrice = DecimalMath::money((string) $line['unit_price']);
                $overrideReason = StringNormalizer::nullableTrim($line['override_reason'] ?? null);
                if (! DecimalMath::isPositive($quotedPrice)) {
                    if ($actorRole !== 'owner' || $overrideReason === null || mb_strlen($overrideReason) < 5) {
                        throw ValidationException::withMessages([
                            "items.{$idx}.unit_price" => ['سعر البيع يجب أن يكون أكبر من صفر — إلا بصلاحية صاحب المصنع وسبب موثق'],
                        ]);
                    }
                    $priceOverrides[] = [
                        'item_id' => $item->id,
                        'reason' => $overrideReason,
                        'after' => ['kind' => 'zero_unit_price', 'stock_bucket' => $lineBucket],
                    ];
                }
                $unitPrice = $quotedPrice;
                $priceMode = (string) ($line['price_mode'] ?? ($item->unit === 'dozen' ? 'dozen' : 'piece'));
                $rawTotalPieces = isset($line['total_pieces']) && $line['total_pieces'] !== null
                    ? (int) $line['total_pieces']
                    : null;

                if ($item->unit === 'piece' && $priceMode === 'dozen') {
                    // Item stored in exact whole pieces; quoted & priced per dozen (12 pieces)
                    $rawQty = isset($line['quantity']) ? DecimalMath::qty((string) $line['quantity']) : null;
                    if ($rawTotalPieces !== null && $rawTotalPieces > 0) {
                        $qty = DecimalMath::qty((string) $rawTotalPieces);
                        if ($rawQty !== null && DecimalMath::isPositive($rawQty) && ! DecimalMath::eq($rawQty, $qty)) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.quantity" => ['تعارض بين الكمية وعدد القطع — يرجى إرسال قيمة متطابقة'],
                            ]);
                        }
                    } else {
                        $qty = $rawQty ?? DecimalMath::qty('0');
                    }
                    if (! DecimalMath::isPositive($qty)) {
                        throw ValidationException::withMessages(["items.{$idx}.quantity" => ['الكمية يجب أن تكون أكبر من صفر']]);
                    }
                    if (! DecimalMath::isWholeNumber($qty)) {
                        throw ValidationException::withMessages(["items.{$idx}.quantity" => ['الكمية للأصناف بالقطعة يجب أن تكون عدداً صحيحاً بدون كسور']]);
                    }
                    $lineSubtotal = DecimalMath::divMoney(
                        DecimalMath::mul($qty, $quotedPrice, DecimalMath::COST_SCALE),
                        '12',
                    );
                    $unitPrice = DecimalMath::divMoney($quotedPrice, '12');
                } elseif ($rawTotalPieces !== null && $rawTotalPieces > 0 && $item->unit === 'dozen') {
                    $perUnit = max(1, (int) $item->pieces_per_unit);
                    $qty = DecimalMath::divQty((string) $rawTotalPieces, (string) $perUnit);
                    $lineSubtotal = DecimalMath::divMoney(
                        DecimalMath::mul((string) $rawTotalPieces, $quotedPrice, DecimalMath::COST_SCALE),
                        (string) $perUnit,
                    );
                } else {
                    $qty = DecimalMath::qty((string) $line['quantity']);
                    if (! DecimalMath::isPositive($qty)) {
                        throw ValidationException::withMessages(["items.{$idx}.quantity" => ['الكمية يجب أن تكون أكبر من صفر']]);
                    }
                    if ($item->unit === 'piece' && ! DecimalMath::isWholeNumber($qty)) {
                        throw ValidationException::withMessages(["items.{$idx}.quantity" => ['الكمية للأصناف بالقطعة يجب أن تكون عدداً صحيحاً بدون كسور']]);
                    }
                    $lineSubtotal = DecimalMath::mulMoney($qty, $unitPrice);
                }

                if (DecimalMath::exceedsMaxMoney($lineSubtotal)) {
                    throw ValidationException::withMessages([
                        "items.{$idx}.unit_price" => ['إجمالي السطر يتجاوز الحد الأقصى المسموح به'],
                    ]);
                }

                $preparedLines[] = [
                    'item_id' => $item->id,
                    'stock_bucket' => (string) ($line['stock_bucket'] ?? 'normal'),
                    'quantity' => $qty,
                    'price_mode' => $priceMode,
                    'quoted_price' => $quotedPrice,
                    'unit_price' => $unitPrice,
                    'subtotal' => $lineSubtotal,
                ];
                $lineSubtotals[] = $lineSubtotal;
            }

            $invoiceSubtotal = DecimalMath::sumMoney($lineSubtotals);
            if (DecimalMath::exceedsMaxMoney($invoiceSubtotal)) {
                throw ValidationException::withMessages(['items' => ['إجمالي الفاتورة يتجاوز الحد الأقصى المسموح به']]);
            }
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
            foreach ($priceOverrides as $override) {
                AuditLogger::log(
                    action: 'sales_invoice.override',
                    entityType: 'sales_invoice',
                    entityId: $invoice->id,
                    userId: $userId,
                    reason: $override['reason'],
                    after: ['item_id' => $override['item_id'], ...$override['after']],
                );
            }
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
                    // Consume DamagedStockLot FIFO with exact allocation record (never silent 0.00 or unlotted pull!).
                    $damagedOut = $this->damagedLots->consumeFifo(
                        itemId: $prepared['item_id'],
                        quantity: $prepared['quantity'],
                        allocatableType: 'sales_invoice_item',
                        allocatableId: $lineRecord->id,
                    );
                    $this->stockBuckets->issueDamaged(
                        itemId: $prepared['item_id'],
                        quantity: $prepared['quantity'],
                        unitCost: $damagedOut['weighted_unit_cost'],
                        referenceType: 'sales_invoice',
                        referenceId: $invoice->id,
                        createdBy: $userId,
                        notes: "بيع فرز تاني فاتورة {$invoiceNumber} (تكلفة مرجعية: {$damagedOut['total_cost']})",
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

            if (DecimalMath::isPositive($chequeAmount) && $chequeDueDate !== null) {
                $this->paymentRecorder->recordPendingCheque(
                    partyId: $party->id,
                    direction: 'in',
                    amount: $chequeAmount,
                    paymentDate: $invoiceDate,
                    dueDate: $chequeDueDate,
                    createdBy: $userId,
                    chequeNumber: $chequeNumber,
                    referenceType: 'sales_invoice',
                    referenceId: $invoice->id,
                    notes: "شيك آجل مع فاتورة بيع {$invoiceNumber}",
                );
            }

            return $invoice->load(['trader:id,name,phone', 'items.item:id,code,name,unit']);
        });
    }
}
