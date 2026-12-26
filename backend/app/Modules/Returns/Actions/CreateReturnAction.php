<?php

declare(strict_types=1);

namespace App\Modules\Returns\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Inventory\Models\StockLot;
use App\Modules\Inventory\Models\StockLotAllocation;
use App\Modules\Inventory\Services\DamagedLotLedgerService;
use App\Modules\Inventory\Services\IssueStockLotService;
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
use App\Support\Auth\RoleResolver;
use App\Support\Math\DecimalMath;
use App\Support\Sequences\NumberSequenceInterface;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CreateReturnAction
{
    private const string MAX_LEGACY_LINE_QTY = '100000.000';

    public function __construct(
        private readonly NumberSequenceInterface $sequences,
        private readonly StockLotReceiverInterface $stockReceiver,
        private readonly IssueStockLotService $stockIssuer,
        private readonly StockBucketServiceInterface $stockBuckets,
        private readonly DamagedLotLedgerService $damagedLots,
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
            $actorRole = RoleResolver::forUserId($userId);

            if ($isLegacy) {
                if ($actorRole !== 'owner') {
                    throw ValidationException::withMessages([
                        'is_legacy' => ['المرتجع التاريخي بدون فاتورة أصلية مسموح لصاحب المصنع فقط'],
                    ]);
                }
                if ($legacyReason === null || mb_strlen($legacyReason) < 10) {
                    throw ValidationException::withMessages([
                        'legacy_reason' => ['يرجى كتابة سبب واضح ومرجع دفتري للمرتجع التاريخي (10 أحرف على الأقل)'],
                    ]);
                }
            } elseif ($originalInvoiceId === null) {
                throw ValidationException::withMessages([
                    'original_invoice_id' => ['يجب ربط المرتجع بالفاتورة الأصلية — أو استخدام مسار (مرتجع تاريخي قبل السيستم) مع سبب ومصدر موثق'],
                ]);
            }

            // Lock ordering step 1: original invoice (eliminates return-vs-cancel race condition)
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
                    if ($returnDate < $origSalesInvoice->invoice_date->format('Y-m-d')) {
                        throw ValidationException::withMessages([
                            'return_date' => ["تاريخ المرتجع ({$returnDate}) لا يمكن أن يسبق تاريخ فاتورة البيع الأصلية ({$origSalesInvoice->invoice_date->format('Y-m-d')})"],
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
                    if ($returnDate < $origPurchaseInvoice->invoice_date->format('Y-m-d')) {
                        throw ValidationException::withMessages([
                            'return_date' => ["تاريخ المرتجع ({$returnDate}) لا يمكن أن يسبق تاريخ فاتورة الشراء الأصلية ({$origPurchaseInvoice->invoice_date->format('Y-m-d')})"],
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
            $batchQtyByLotId = [];
            $salesLotRemainingByLine = [];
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
                $returnCostAllocations = [];

                if ($isLegacy) {
                    if (DecimalMath::gt($qty, self::MAX_LEGACY_LINE_QTY)) {
                        throw ValidationException::withMessages([
                            "items.{$idx}.quantity" => ['الكمية تتجاوز الحد الأقصى المسموح للمرتجع التاريخي'],
                        ]);
                    }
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
                    } else {
                        // Legacy purchase return MUST reference an exact StockLot owned by this supplier — NO global FIFO!
                        $legacyLotId = isset($line['original_lot_id']) ? (int) $line['original_lot_id'] : 0;
                        if ($legacyLotId <= 0) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.original_lot_id" => ['مرتجع الشراء التاريخي يجب أن يرتبط بدفعة محددة (original_lot_id) تخص هذا المورد — ممنوع السحب FIFO عام'],
                            ]);
                        }
                        /** @var StockLot|null $lot */
                        $lot = StockLot::query()
                            ->where('id', $legacyLotId)
                            ->where('item_id', $item->id)
                            ->lockForUpdate()
                            ->first();
                        if ($lot === null || (int) $lot->party_id !== $partyId) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.original_lot_id" => ['الدفعة المحددة غير موجودة أو لا تخص هذا المورد أو لا تطابق الصنف'],
                            ]);
                        }
                        if ($lot->source_type !== 'purchase' || $lot->source_id === null) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.original_lot_id" => ['مرتجع الشراء التاريخي يقبل دفعات الشراء الموثقة فقط (source_type=purchase مع سطر شراء أصلي)'],
                            ]);
                        }
                        $sourcePurchaseLine = PurchaseInvoiceItem::query()->whereKey($lot->source_id)->first();
                        $sourcePurchaseInv = $sourcePurchaseLine !== null
                            ? PurchaseInvoice::query()->whereKey($sourcePurchaseLine->purchase_invoice_id)->first()
                            : null;
                        if (
                            $sourcePurchaseLine === null
                            || $sourcePurchaseInv === null
                            || $sourcePurchaseInv->status !== 'posted'
                            || (int) $sourcePurchaseInv->party_id !== $partyId
                            || (int) $sourcePurchaseLine->item_id !== $item->id
                        ) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.original_lot_id" => ['سطر الشراء المرتبط بهذه الدفعة غير موجود أو ملغي أو لا يخص هذا المورد'],
                            ]);
                        }
                        if ($returnDate < $lot->received_date->format('Y-m-d')) {
                            throw ValidationException::withMessages([
                                'return_date' => ['تاريخ المرتجع لا يمكن أن يسبق تاريخ استلام دفعة المورد'],
                            ]);
                        }
                        $lotCostMoney = DecimalMath::money((string) $lot->unit_cost);
                        if (! DecimalMath::eq($unitPrice, $lotCostMoney) && ($overrideReason === null || mb_strlen($overrideReason) < 5)) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.unit_price" => ["سعر المرتجع ({$unitPrice}) يختلف عن تكلفة الدفعة الأصلية ({$lotCostMoney}) — أدخل سبب تعديل السعر (override_reason)"],
                            ]);
                        }
                        $lotUsedInReq = $batchQtyByLotId[$legacyLotId] ?? '0.000';
                        $lotAvailable = DecimalMath::subQty((string) $lot->remaining_qty, $lotUsedInReq);
                        if (DecimalMath::lt($lotAvailable, $qty)) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.quantity" => ["المتبقي الفعلي في دفعة هذا المورد هو {$lotAvailable} فقط (تراكمياً داخل الطلب)"],
                            ]);
                        }
                        $batchQtyByLotId[$legacyLotId] = DecimalMath::addQty($lotUsedInReq, $qty);
                        $supplierLotId = (int) $lot->id;
                        $unitCost = DecimalMath::cost((string) $lot->unit_cost);
                        $costSource = 'legacy_lot';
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
                    $unitPrice = $this->resolveUnitPrice($line, $derivedPrice, $qty, $overrideReason, $idx, $actorRole);

                    // Exact allocation-by-allocation COGS reversal across multi-price lots (never flat average!)
                    if ($origLine->stock_bucket === 'damaged') {
                        $costSource = 'damaged_bucket';
                        $unitCost = '0.0000';
                        $cogsAmount = '0.00';
                    } else {
                        if (! isset($salesLotRemainingByLine[$salesLineId])) {
                            $salesLotRemainingByLine[$salesLineId] = $this->loadRemainingSalesLineAllocations($salesLineId);
                        }
                        $allocated = $this->consumeSalesLineAllocations($salesLotRemainingByLine[$salesLineId], $qty);
                        if (DecimalMath::isPositive($allocated['unallocated_qty']) || $allocated['consumed'] === []) {
                            throw ValidationException::withMessages([
                                "items.{$idx}.sales_invoice_item_id" => ["تخصيصات التكلفة الأصلية المتبقية لا تغطي كامل الكمية المطلوبة ({$qty}؛ ناقص {$allocated['unallocated_qty']}) — لا يمكن عكس COGS ناقصاً أو بتقدير صامت"],
                            ]);
                        }
                        $returnCostAllocations = $allocated['consumed'];
                        $cogsAmount = $allocated['total_cost'];
                        $unitCost = DecimalMath::costPerUnit($cogsAmount, $qty);
                        $costSource = 'original_allocation';
                    }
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
                    if ($lot === null) {
                        throw ValidationException::withMessages([
                            "items.{$idx}.quantity" => ['دفعة هذا المورد غير موجودة — لا يمكن السحب من دفعة مورد آخر'],
                        ]);
                    }
                    $lotUsedInReq = $batchQtyByLotId[(int) $lot->id] ?? '0.000';
                    $lotAvailable = DecimalMath::subQty((string) $lot->remaining_qty, $lotUsedInReq);
                    if (DecimalMath::lt($lotAvailable, $qty)) {
                        throw ValidationException::withMessages([
                            "items.{$idx}.quantity" => ["المتبقي الفعلي في دفعة هذا المورد هو {$lotAvailable} فقط (تراكمياً داخل الطلب — لا يمكن السحب من دفعة أخرى)"],
                        ]);
                    }
                    $batchQtyByLotId[(int) $lot->id] = DecimalMath::addQty($lotUsedInReq, $qty);
                    $supplierLotId = (int) $lot->id;
                    $unitCost = DecimalMath::cost((string) $lot->unit_cost);
                    $costSource = 'original_lot';

                    $derivedPrice = $this->effectiveNetUnitPrice(
                        (string) $origLine->subtotal,
                        (string) $origLine->quantity,
                        (string) $origPurchaseInvoice->subtotal,
                        (string) $origPurchaseInvoice->discount,
                    );
                    $unitPrice = $this->resolveUnitPrice($line, $derivedPrice, $qty, $overrideReason, $idx, $actorRole);
                }

                $lineSub = DecimalMath::mulMoney($qty, $unitPrice);
                if (DecimalMath::exceedsMaxMoney($lineSub)) {
                    throw ValidationException::withMessages(["items.{$idx}.unit_price" => ['إجمالي السطر يتجاوز الحد الأقصى المسموح به']]);
                }

                $prepared[] = [
                    'item' => $item,
                    'sales_invoice_item_id' => $salesLineId,
                    'purchase_invoice_item_id' => $purchaseLineId,
                    'original_lot_id' => $supplierLotId,
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'subtotal' => $lineSub,
                    'unit_cost' => $unitCost,
                    'cogs_amount' => $cogsAmount,
                    'cost_source' => $costSource,
                    'override_reason' => $overrideReason,
                    'condition' => $condition,
                    'cost_allocations' => $returnCostAllocations,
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
                    'original_lot_id' => $line['original_lot_id'],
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
                    foreach ($line['cost_allocations'] as $ca) {
                        DB::table('return_cost_allocations')->insert([
                            'return_item_id' => $itemRow->id,
                            'sales_invoice_item_id' => $line['sales_invoice_item_id'],
                            'stock_lot_id' => $ca['stock_lot_id'],
                            'quantity' => $ca['quantity'],
                            'unit_cost' => $ca['unit_cost'],
                            'created_at' => now(),
                        ]);
                    }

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
                        $this->damagedLots->receiveLot(
                            itemId: $item->id,
                            sourceType: 'sales_return',
                            sourceId: $doc->id,
                            quantity: $line['quantity'],
                            unitCost: $line['unit_cost'],
                            receivedDate: $returnDate,
                            returnItemId: $itemRow->id,
                            notes: "مرتجع تالف/فرز تاني {$returnNumber}",
                        );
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
                    // Strict exact-lot deduction — ZERO fallback to any other lot or supplier!
                    $this->stockIssuer->issueFromExactLot(
                        itemId: $item->id,
                        lotId: (int) $line['original_lot_id'],
                        quantity: $line['quantity'],
                        allocatableType: 'return_item',
                        allocatableId: $itemRow->id,
                        referenceType: 'return',
                        referenceId: $doc->id,
                        createdBy: $userId,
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

    /**
     * Loads remaining unreturned lot allocations for a sales invoice line ordered deterministically.
     *
     * @return list<array{stock_lot_id: int, remaining: string, unit_cost: string}>
     */
    private function loadRemainingSalesLineAllocations(int $salesLineId): array
    {
        $origAllocs = StockLotAllocation::query()
            ->where('allocatable_type', 'sales_invoice_item')
            ->where('allocatable_id', $salesLineId)
            ->orderBy('id')
            ->get();

        $prevRows = DB::table('return_cost_allocations')
            ->join('return_items', 'return_items.id', '=', 'return_cost_allocations.return_item_id')
            ->join('returns', 'returns.id', '=', 'return_items.return_id')
            ->where('returns.status', 'posted')
            ->where('return_cost_allocations.sales_invoice_item_id', $salesLineId)
            ->groupBy('return_cost_allocations.stock_lot_id')
            ->selectRaw('return_cost_allocations.stock_lot_id, COALESCE(SUM(return_cost_allocations.quantity), 0) AS returned_qty')
            ->pluck('returned_qty', 'stock_lot_id');

        $alreadyReturnedByLot = [];
        foreach ($prevRows as $lotId => $qty) {
            $alreadyReturnedByLot[(int) $lotId] = DecimalMath::qty((string) $qty);
        }

        $result = [];
        foreach ($origAllocs as $alloc) {
            $lotId = (int) $alloc->stock_lot_id;
            $origQty = DecimalMath::qty((string) $alloc->quantity);
            $deducted = $alreadyReturnedByLot[$lotId] ?? '0.000';
            if (DecimalMath::gt($deducted, $origQty)) {
                $alreadyReturnedByLot[$lotId] = DecimalMath::subQty($deducted, $origQty);
                $rem = '0.000';
            } else {
                $alreadyReturnedByLot[$lotId] = '0.000';
                $rem = DecimalMath::subQty($origQty, $deducted);
            }
            if (DecimalMath::isPositive($rem)) {
                $result[] = [
                    'stock_lot_id' => $lotId,
                    'remaining' => $rem,
                    'unit_cost' => DecimalMath::cost((string) $alloc->unit_cost),
                ];
            }
        }

        return $result;
    }

    /**
     * @param  list<array{stock_lot_id: int, remaining: string, unit_cost: string}>  $pool
     * @return array{total_cost: string, unallocated_qty: string, consumed: list<array{stock_lot_id: int, quantity: string, unit_cost: string}>}
     */
    private function consumeSalesLineAllocations(array &$pool, string $qty): array
    {
        $left = DecimalMath::qty($qty);
        $consumed = [];
        $costParts = [];

        foreach ($pool as &$entry) {
            if (! DecimalMath::isPositive($left)) {
                break;
            }
            if (! DecimalMath::isPositive($entry['remaining'])) {
                continue;
            }
            $take = DecimalMath::lt($entry['remaining'], $left) ? $entry['remaining'] : $left;
            $entry['remaining'] = DecimalMath::subQty($entry['remaining'], $take);
            $left = DecimalMath::subQty($left, $take);
            $consumed[] = [
                'stock_lot_id' => $entry['stock_lot_id'],
                'quantity' => $take,
                'unit_cost' => $entry['unit_cost'],
            ];
            $costParts[] = DecimalMath::mul($take, $entry['unit_cost'], 8);
        }
        unset($entry);

        return [
            'total_cost' => $costParts !== [] ? DecimalMath::sum($costParts, DecimalMath::MONEY_SCALE) : '0.00',
            'unallocated_qty' => $left,
            'consumed' => $consumed,
        ];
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
        string $qty,
        ?string $overrideReason,
        int $idx,
        string $actorRole,
    ): string {
        if (! isset($line['unit_price']) || trim((string) $line['unit_price']) === '') {
            return $derivedPrice;
        }

        $submitted = DecimalMath::money((string) $line['unit_price']);
        // Total-line tolerance (max 0.01 EGP across the entire line, NEVER per-unit × qty!)
        $submittedLine = DecimalMath::mulMoney($submitted, $qty);
        $derivedLine = DecimalMath::mulMoney($derivedPrice, $qty);
        $absLineDiff = ltrim(DecimalMath::subMoney($submittedLine, $derivedLine), '-');

        if (DecimalMath::lte($absLineDiff, '0.01')) {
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
