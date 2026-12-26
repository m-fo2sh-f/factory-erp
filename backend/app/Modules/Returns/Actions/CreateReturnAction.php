<?php

declare(strict_types=1);

namespace App\Modules\Returns\Actions;

use App\Modules\Auth\Models\User;
use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Inventory\Models\DamagedStockLot;
use App\Modules\Inventory\Models\StockLot;
use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Contracts\PaymentRecorderInterface;
use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Purchases\Models\PurchaseInvoiceItem;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Returns\Models\ReturnItem;
use App\Modules\Sales\Models\SalesInvoice;
use App\Modules\Sales\Models\SalesInvoiceItem;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Math\DecimalMath;
use App\Support\Sequences\NumberSequenceInterface;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CreateReturnAction
{
    public function __construct(
        private readonly NumberSequenceInterface $sequences,
        private readonly StockLotReceiverInterface $stockReceiver,
        private readonly StockLotIssuerInterface $stockIssuer,
        private readonly StockBucketServiceInterface $stockBuckets,
        private readonly PartyLedgerInterface $partyLedger,
        private readonly PaymentRecorderInterface $paymentRecorder,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function execute(array $data, int $userId): ReturnDocument
    {
        return DB::transaction(function () use ($data, $userId): ReturnDocument {
            $type = (string) $data['type'];
            $partyId = (int) $data['party_id'];
            $returnDate = (string) $data['return_date'];
            $isLegacy = (bool) ($data['is_legacy'] ?? false);
            $legacyReason = StringNormalizer::nullableTrim($data['legacy_reason'] ?? null);
            $refundedAmount = DecimalMath::money((string) ($data['refunded_amount'] ?? '0.00'));
            $rawItems = array_values((array) $data['items']);
            $originalInvoiceId = isset($data['original_invoice_id']) ? (int) $data['original_invoice_id'] : null;

            DatePolicyGuard::assertAllowed($returnDate, 'return_date');

            $actor = User::query()->select(['id', 'role'])->find($userId);
            $actorRole = (string) ($actor?->role ?? 'owner');

            if ($isLegacy) {
                if ($actorRole !== 'owner') {
                    throw ValidationException::withMessages([
                        'is_legacy' => ['المرتجع التاريخي بدون فاتورة أصلية مسموح لصاحب المصنع فقط'],
                    ]);
                }
                if ($legacyReason === null || mb_strlen($legacyReason) < 5) {
                    throw ValidationException::withMessages([
                        'legacy_reason' => ['يرجى كتابة سبب واضح للمرتجع التاريخي بدون فاتورة أصلية (5 أحرف على الأقل)'],
                    ]);
                }
            } elseif ($originalInvoiceId === null) {
                throw ValidationException::withMessages([
                    'original_invoice_id' => ['يجب ربط المرتجع بالفاتورة الأصلية — أو استخدام مسار (مرتجع تاريخي قبل السيستم) مع سبب وتكلفة موثقة'],
                ]);
            }

            // Lock ordering step 1: original invoice (eliminates return-vs-cancel race condition!)
            $origSalesInvoice = null;
            $origPurchaseInvoice = null;
            $salesLinesById = collect();
            $purchaseLinesById = collect();
            $alreadyReturnedByLineId = [];

            if (! $isLegacy && $originalInvoiceId !== null) {
                if ($type === 'sales_return') {
                    $origSalesInvoice = SalesInvoice::query()
                        ->where('id', $originalInvoiceId)
                        ->lockForUpdate()
                        ->first();
                    if ($origSalesInvoice === null || (int) $origSalesInvoice->party_id !== $partyId || $origSalesInvoice->status !== 'posted') {
                        throw ValidationException::withMessages([
                            'original_invoice_id' => ['فاتورة البيع الأصلية غير موجودة أو ملغاة أو لا تخص هذا التاجر'],
                        ]);
                    }
                    $salesLinesById = $origSalesInvoice->items()->orderBy('id')->get()->keyBy('id');
                    $lineIds = $salesLinesById->keys()->all();
                    if ($lineIds !== []) {
                        $rows = ReturnItem::query()
                            ->join('returns', 'returns.id', '=', 'return_items.return_id')
                            ->where('returns.status', 'posted')
                            ->whereIn('return_items.sales_invoice_item_id', $lineIds)
                            ->groupBy('return_items.sales_invoice_item_id')
                            ->selectRaw('return_items.sales_invoice_item_id AS line_id, COALESCE(SUM(return_items.quantity), 0) AS qty')
                            ->get();
                        foreach ($rows as $row) {
                            $alreadyReturnedByLineId[(int) $row->line_id] = DecimalMath::qty((string) $row->qty);
                        }
                    }
                } else {
                    $origPurchaseInvoice = PurchaseInvoice::query()
                        ->where('id', $originalInvoiceId)
                        ->lockForUpdate()
                        ->first();
                    if ($origPurchaseInvoice === null || (int) $origPurchaseInvoice->party_id !== $partyId || $origPurchaseInvoice->status !== 'posted') {
                        throw ValidationException::withMessages([
                            'original_invoice_id' => ['فاتورة الشراء الأصلية غير موجودة أو ملغاة أو لا تخص هذا المورد'],
                        ]);
                    }
                    $purchaseLinesById = $origPurchaseInvoice->items()->orderBy('id')->get()->keyBy('id');
                    $lineIds = $purchaseLinesById->keys()->all();
                    if ($lineIds !== []) {
                        $rows = ReturnItem::query()
                            ->join('returns', 'returns.id', '=', 'return_items.return_id')
                            ->where('returns.status', 'posted')
                            ->whereIn('return_items.purchase_invoice_item_id', $lineIds)
                            ->groupBy('return_items.purchase_invoice_item_id')
                            ->selectRaw('return_items.purchase_invoice_item_id AS line_id, COALESCE(SUM(return_items.quantity), 0) AS qty')
                            ->get();
                        foreach ($rows as $row) {
                            $alreadyReturnedByLineId[(int) $row->line_id] = DecimalMath::qty((string) $row->qty);
                        }
                    }
                }
            }

            // Lock ordering step 2: party
            $party = Party::query()->where('id', $partyId)->lockForUpdate()->first();
            $expectedPartyType = $type === 'sales_return' ? 'trader' : 'supplier';
            if ($party === null || $party->type !== $expectedPartyType) {
                throw ValidationException::withMessages([
                    'party_id' => [$type === 'sales_return' ? 'يجب اختيار تاجر لمرتجع المبيعات' : 'يجب اختيار مورد لمرتجع المشتريات'],
                ]);
            }

            // Lock ordering step 3: items ascending
            $itemIds = array_values(array_unique(array_map(static fn (array $l): int => (int) $l['item_id'], $rawItems)));
            sort($itemIds);
            $lockedItems = Item::query()->whereIn('id', $itemIds)->orderBy('id')->lockForUpdate()->get()->keyBy('id');

            $batchQtyBySourceLine = [];
            $prepared = [];
            $subtotals = [];

            foreach ($rawItems as $idx => $line) {
                /** @var Item|null $item */
                $item = $lockedItems->get((int) $line['item_id']);
                if ($item === null) {
                    throw ValidationException::withMessages(["items.{$idx}.item_id" => ['الصنف المحدد غير موجود']]);
                }
                if (! $item->is_active) {
                    throw ValidationException::withMessages(["items.{$idx}.item_id" => ["الصنف ({$item->name}) موقوف حالياً"]]);
                }
                if ($type === 'sales_return' && $item->type !== 'finished') {
                    throw ValidationException::withMessages(["items.{$idx}.item_id" => ['مرتجع المبيعات مخصص للمنتجات التامة فقط']]);
                }
                if ($type === 'purchase_return' && ! in_array($item->type, ['fabric', 'supply'], true)) {
                    throw ValidationException::withMessages(["items.{$idx}.item_id" => ['مرتجع المشتريات مخصص للخامات والمستلزمات فقط']]);
                }

                $qty = DecimalMath::qty((string) $line['quantity']);
                if (! DecimalMath::isPositive($qty)) {
                    throw ValidationException::withMessages(["items.{$idx}.quantity" => ['الكمية يجب أن تكون أكبر من صفر']]);
                }
                if ($item->unit === 'piece' && ! DecimalMath::isWholeNumber($qty)) {
                    throw ValidationException::withMessages(["items.{$idx}.quantity" => ['الكمية للأصناف بالقطعة يجب أن تكون عدداً صحيحاً بدون كسور']]);
                }

                $condition = $type === 'purchase_return' ? 'good' : (string) ($line['condition'] ?? 'good');
                $overrideReason = StringNormalizer::nullableTrim($line['override_reason'] ?? null);
                $salesLineId = null;
                $purchaseLineId = null;
                $supplierLotId = null;
                $unitCost = '0.0000';
                $cogsAmount = '0.00';
                $costSource = 'legacy_manual';

                if ($isLegacy) {
                    if (! isset($line['unit_price']) || trim((string) $line['unit_price']) === '') {
                        throw ValidationException::withMessages(["items.{$idx}.unit_price" => ['يرجى إدخال السعر للمرتجع التاريخي']]);
                    }
                    $unitPrice = DecimalMath::money((string) $line['unit_price']);
                    if (! DecimalMath::isPositive($unitPrice)) {
                        throw ValidationException::withMessages(["items.{$idx}.unit_price" => ['سعر المرتجع يجب أن يكون أكبر من صفر']]);
                    }
                    if ($type === 'sales_return') {
                        if (! isset($line['legacy_unit_cost']) || trim((string) $line['legacy_unit_cost']) === '') {
                            throw ValidationException::withMessages([
                                "items.{$idx}.legacy_unit_cost" => ['يرجى إدخال تكلفة الوحدة الموثقة للمرتجع التاريخي (ممنوع تركها صفراً أو تقديراً صامتاً)'],
                            ]);
                        }
                        $unitCost = DecimalMath::cost((string) $line['legacy_unit_cost']);
                        if (! DecimalMath::isPositive($unitCost)) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.legacy_unit_cost" => ['تكلفة الوحدة الموثقة يجب أن تكون أكبر من صفر'],
                            ]);
                        }
                        $cogsAmount = DecimalMath::mulMoney($qty, $unitCost);
                    }
                } elseif ($type === 'sales_return' && $origSalesInvoice !== null) {
                    $explicitLineId = isset($line['sales_invoice_item_id']) ? (int) $line['sales_invoice_item_id'] : null;
                    /** @var SalesInvoiceItem|null $origLine */
                    if ($explicitLineId !== null) {
                        $origLine = $salesLinesById->get($explicitLineId);
                        if ($origLine === null || (int) $origLine->item_id !== $item->id) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.sales_invoice_item_id" => ['سطر فاتورة البيع المحدد لا ينتمي لهذه الفاتورة أو لا يطابق الصنف'],
                            ]);
                        }
                    } else {
                        $matches = $salesLinesById->filter(static fn (SalesInvoiceItem $sl): bool => (int) $sl->item_id === $item->id);
                        if ($matches->count() !== 1) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.item_id" => [$matches->isEmpty()
                                    ? 'هذا الصنف غير موجود في فاتورة البيع الأصلية'
                                    : 'هذا الصنف مكرر في الفاتورة الأصلية — يرجى تحديد السطر بدقة'],
                            ]);
                        }
                        $origLine = $matches->first();
                    }

                    $salesLineId = (int) $origLine->id;
                    $prevQty = DecimalMath::addQty(
                        $alreadyReturnedByLineId[$salesLineId] ?? '0.000',
                        $batchQtyBySourceLine["S:{$salesLineId}"] ?? '0.000',
                    );
                    $remaining = DecimalMath::subQty((string) $origLine->quantity, $prevQty);
                    if (DecimalMath::gt($qty, $remaining)) {
                        throw ValidationException::withMessages([
                            "items.{$idx}.quantity" => ["الكمية المطلوبة ({$qty}) أكبر من المتبقي القابل للإرجاع ({$remaining}) من سطر الفاتورة الأصلية"],
                        ]);
                    }
                    $batchQtyBySourceLine["S:{$salesLineId}"] = DecimalMath::addQty(
                        $batchQtyBySourceLine["S:{$salesLineId}"] ?? '0.000',
                        $qty,
                    );

                    $derivedPrice = $this->effectiveNetUnitPrice(
                        (string) $origLine->subtotal,
                        (string) $origLine->quantity,
                        (string) $origSalesInvoice->subtotal,
                        (string) $origSalesInvoice->discount,
                    );
                    $unitPrice = $this->resolveUnitPrice($line, $derivedPrice, $overrideReason, $idx, $actorRole);

                    if (DecimalMath::isPositive((string) $origLine->quantity)) {
                        $unitCost = DecimalMath::costPerUnit((string) $origLine->cogs_amount, (string) $origLine->quantity);
                        $cogsAmount = DecimalMath::mulMoney($qty, $unitCost);
                    }
                    $costSource = 'original_allocation';
                } else {
                    // purchase_return linked to original purchase invoice & exact supplier lot
                    $explicitLineId = isset($line['purchase_invoice_item_id']) ? (int) $line['purchase_invoice_item_id'] : null;
                    /** @var PurchaseInvoiceItem|null $origLine */
                    if ($explicitLineId !== null) {
                        $origLine = $purchaseLinesById->get($explicitLineId);
                        if ($origLine === null || (int) $origLine->item_id !== $item->id) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.purchase_invoice_item_id" => ['سطر فاتورة الشراء المحدد لا ينتمي لهذه الفاتورة أو لا يطابق الصنف'],
                            ]);
                        }
                    } else {
                        $matches = $purchaseLinesById->filter(static fn (PurchaseInvoiceItem $pl): bool => (int) $pl->item_id === $item->id);
                        if ($matches->count() !== 1) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.item_id" => [$matches->isEmpty()
                                    ? 'هذا الصنف غير موجود في فاتورة الشراء الأصلية'
                                    : 'هذا الصنف مكرر في الفاتورة الأصلية — يرجى تحديد السطر بدقة'],
                            ]);
                        }
                        $origLine = $matches->first();
                    }

                    $purchaseLineId = (int) $origLine->id;
                    $prevQty = DecimalMath::addQty(
                        $alreadyReturnedByLineId[$purchaseLineId] ?? '0.000',
                        $batchQtyBySourceLine["P:{$purchaseLineId}"] ?? '0.000',
                    );
                    $remaining = DecimalMath::subQty((string) $origLine->quantity, $prevQty);
                    if (DecimalMath::gt($qty, $remaining)) {
                        throw ValidationException::withMessages([
                            "items.{$idx}.quantity" => ["الكمية المطلوبة ({$qty}) أكبر من المتبقي القابل للإرجاع ({$remaining}) من سطر فاتورة الشراء"],
                        ]);
                    }
                    $batchQtyBySourceLine["P:{$purchaseLineId}"] = DecimalMath::addQty(
                        $batchQtyBySourceLine["P:{$purchaseLineId}"] ?? '0.000',
                        $qty,
                    );

                    /** @var StockLot|null $lot */
                    $lot = StockLot::query()
                        ->where('source_type', 'purchase')
                        ->where('source_id', $purchaseLineId)
                        ->lockForUpdate()
                        ->first();
                    if ($lot === null || DecimalMath::lt((string) $lot->remaining_qty, $qty)) {
                        $avail = $lot !== null ? DecimalMath::qty((string) $lot->remaining_qty) : '0.000';
                        throw ValidationException::withMessages([
                            "items.{$idx}.quantity" => ["المتبقي الفعلي في دفعة هذا المورد هو {$avail} فقط (لا يمكن السحب من دفعة مورد آخر)"],
                        ]);
                    }
                    $supplierLotId = (int) $lot->id;
                    $unitCost = DecimalMath::cost((string) $lot->unit_cost);
                    $costSource = 'original_lot';

                    $derivedPrice = $this->effectiveNetUnitPrice(
                        (string) $origLine->subtotal,
                        (string) $origLine->quantity,
                        (string) $origPurchaseInvoice->subtotal,
                        (string) $origPurchaseInvoice->discount,
                    );
                    $unitPrice = $this->resolveUnitPrice($line, $derivedPrice, $overrideReason, $idx, $actorRole);
                }

                $lineSub = DecimalMath::mulMoney($qty, $unitPrice);
                if (DecimalMath::exceedsMaxMoney($lineSub)) {
                    throw ValidationException::withMessages(["items.{$idx}.unit_price" => ['إجمالي السطر يتجاوز الحد الأقصى المسموح به']]);
                }

                $prepared[] = [
                    'item' => $item,
                    'sales_invoice_item_id' => $salesLineId,
                    'purchase_invoice_item_id' => $purchaseLineId,
                    'supplier_lot_id' => $supplierLotId,
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'subtotal' => $lineSub,
                    'unit_cost' => $unitCost,
                    'cogs_amount' => $cogsAmount,
                    'cost_source' => $costSource,
                    'override_reason' => $overrideReason,
                    'condition' => $condition,
                ];
                $subtotals[] = $lineSub;
            }

            $totalAmount = DecimalMath::sumMoney($subtotals);
            if (! DecimalMath::isPositive($totalAmount)) {
                throw ValidationException::withMessages(['items' => ['إجمالي المرتجع يجب أن يكون أكبر من صفر']]);
            }
            if (DecimalMath::exceedsMaxMoney($totalAmount)) {
                throw ValidationException::withMessages(['items' => ['إجمالي المرتجع يتجاوز الحد الأقصى المسموح به']]);
            }
            if (DecimalMath::gt($refundedAmount, $totalAmount)) {
                throw ValidationException::withMessages(['refunded_amount' => ['المبلغ المردود كاش لا يمكن أن يزيد عن إجمالي المرتجع']]);
            }

            $seqKey = $type === 'sales_return' ? 'return_sales' : 'return_purchase';
            $prefix = $type === 'sales_return' ? 'SRT' : 'PRT';
            $returnNumber = $this->sequences->next($seqKey, $prefix, 6);

            $doc = ReturnDocument::query()->create([
                'return_number' => $returnNumber,
                'type' => $type,
                'party_id' => $party->id,
                'original_invoice_id' => $isLegacy ? null : $originalInvoiceId,
                'return_date' => $returnDate,
                'total_amount' => $totalAmount,
                'refunded_amount' => $refundedAmount,
                'status' => 'posted',
                'is_legacy' => $isLegacy,
                'legacy_reason' => $isLegacy ? $legacyReason : null,
                'notes' => StringNormalizer::nullableTrim($data['notes'] ?? null),
                'created_by' => $userId,
            ]);

            foreach ($prepared as $line) {
                /** @var Item $item */
                $item = $line['item'];
                $itemRow = ReturnItem::query()->create([
                    'return_id' => $doc->id,
                    'item_id' => $item->id,
                    'sales_invoice_item_id' => $line['sales_invoice_item_id'],
                    'purchase_invoice_item_id' => $line['purchase_invoice_item_id'],
                    'quantity' => $line['quantity'],
                    'unit_price' => $line['unit_price'],
                    'subtotal' => $line['subtotal'],
                    'unit_cost' => $line['unit_cost'],
                    'cogs_amount' => $line['cogs_amount'],
                    'cost_source' => $line['cost_source'],
                    'override_reason' => $line['override_reason'],
                    'condition' => $line['condition'],
                ]);

                if ($type === 'sales_return') {
                    if ($line['condition'] === 'good') {
                        $lot = $this->stockReceiver->receiveLot(
                            itemId: $item->id,
                            partyId: $party->id,
                            sourceType: 'sales_return',
                            sourceId: $itemRow->id,
                            quantity: $line['quantity'],
                            unitCost: $line['unit_cost'],
                            receivedDate: $returnDate,
                            referenceType: 'return',
                            referenceId: $doc->id,
                            createdBy: $userId,
                            notes: "مرتجع سليم {$returnNumber}",
                        );
                        $itemRow->update(['stock_lot_id' => $lot->id]);
                    } else {
                        DamagedStockLot::query()->create([
                            'item_id' => $item->id,
                            'source_type' => 'sales_return',
                            'source_id' => $doc->id,
                            'return_item_id' => $itemRow->id,
                            'unit_cost' => $line['unit_cost'],
                            'initial_qty' => $line['quantity'],
                            'remaining_qty' => $line['quantity'],
                            'received_date' => $returnDate,
                            'notes' => "مرتجع تالف/فرز تاني {$returnNumber}",
                        ]);
                        $this->stockBuckets->receiveDamaged(
                            itemId: $item->id,
                            quantity: $line['quantity'],
                            unitCost: $line['unit_cost'],
                            referenceType: 'return',
                            referenceId: $doc->id,
                            createdBy: $userId,
                            notes: "مرتجع تالف/فرز تاني {$returnNumber}",
                        );
                    }
                } else {
                    $this->stockIssuer->issueFromLots(
                        itemId: $item->id,
                        quantity: $line['quantity'],
                        allocatableType: 'return_item',
                        allocatableId: $itemRow->id,
                        referenceType: 'return',
                        referenceId: $doc->id,
                        createdBy: $userId,
                        preferredLotId: $line['supplier_lot_id'],
                        notes: "مرتجع لمورد {$returnNumber}",
                    );
                }

                if ($line['override_reason'] !== null) {
                    AuditLogger::log(
                        action: 'return.price_override',
                        entityType: 'return_item',
                        entityId: $itemRow->id,
                        userId: $userId,
                        reason: $line['override_reason'],
                        after: ['unit_price' => $line['unit_price'], 'item_id' => $item->id],
                    );
                }
            }

            if ($isLegacy) {
                AuditLogger::log(
                    action: 'return.legacy_created',
                    entityType: 'return',
                    entityId: $doc->id,
                    userId: $userId,
                    reason: $legacyReason,
                    after: ['return_number' => $returnNumber, 'total_amount' => $totalAmount],
                );
            }

            $this->partyLedger->appendEntry(
                partyId: $party->id,
                entryType: 'return',
                transactionDate: $returnDate,
                addition: '0.00',
                deduction: $totalAmount,
                description: $type === 'sales_return' ? "مرتجع مبيعات {$returnNumber}" : "مرتجع مشتريات {$returnNumber}",
                referenceType: 'return',
                referenceId: $doc->id,
                createdBy: $userId,
            );

            if (DecimalMath::isPositive($refundedAmount)) {
                $this->paymentRecorder->recordClearedPayment(
                    partyId: $party->id,
                    direction: $type === 'sales_return' ? 'out' : 'in',
                    method: 'cash',
                    amount: $refundedAmount,
                    paymentDate: $returnDate,
                    ledgerDescription: $type === 'sales_return' ? "رد نقدي عن مرتجع {$returnNumber}" : "استرداد نقدي من مورد عن مرتجع {$returnNumber}",
                    ledgerSide: 'addition',
                    createdBy: $userId,
                    referenceType: 'return',
                    referenceId: $doc->id,
                );
            }

            return $doc->load(['party:id,name,type', 'items.item:id,code,name,unit']);
        });
    }

    private function effectiveNetUnitPrice(
        string $lineSubtotal,
        string $lineQty,
        string $invoiceSubtotal,
        string $invoiceDiscount,
    ): string {
        $netLine = DecimalMath::money($lineSubtotal);
        if (DecimalMath::isPositive($invoiceDiscount) && DecimalMath::isPositive($invoiceSubtotal)) {
            $share = DecimalMath::div(
                DecimalMath::mul($lineSubtotal, $invoiceDiscount, 8),
                $invoiceSubtotal,
                DecimalMath::MONEY_SCALE,
            );
            $netLine = DecimalMath::subMoney($lineSubtotal, $share);
        }

        return DecimalMath::divMoney($netLine, $lineQty);
    }

    /**
     * @param  array<string, mixed>  $line
     */
    private function resolveUnitPrice(
        array $line,
        string $derivedPrice,
        ?string $overrideReason,
        int $idx,
        string $actorRole,
    ): string {
        if (! isset($line['unit_price']) || trim((string) $line['unit_price']) === '') {
            return $derivedPrice;
        }

        $submitted = DecimalMath::money((string) $line['unit_price']);
        $diff = DecimalMath::subMoney($submitted, $derivedPrice);
        $absDiff = ltrim($diff, '-');

        if (DecimalMath::lte($absDiff, '0.02')) {
            return $submitted;
        }

        if ($actorRole !== 'owner' || $overrideReason === null || mb_strlen($overrideReason) < 3) {
            throw ValidationException::withMessages([
                "items.{$idx}.unit_price" => [
                    "سعر المرتجع ({$submitted}) يختلف عن السعر الصافي الأصلي ({$derivedPrice}) — يلزم صلاحية صاحب المصنع وسبب موثق لتعديل السعر",
                ],
            ]);
        }

        return $submitted;
    }
}
