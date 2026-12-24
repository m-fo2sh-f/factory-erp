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
use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Returns\Models\ReturnItem;
use App\Modules\Sales\Models\SalesInvoice;
use App\Modules\Sales\Models\SalesInvoiceItem;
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
            $refundedAmount = DecimalMath::money((string) ($data['refunded_amount'] ?? '0.00'));
            $rawItems = array_values((array) $data['items']);

            $party = Party::query()->where('id', $partyId)->lockForUpdate()->first();
            $expectedPartyType = $type === 'sales_return' ? 'trader' : 'supplier';
            if ($party === null || $party->type !== $expectedPartyType) {
                throw ValidationException::withMessages([
                    'party_id' => [$type === 'sales_return' ? 'يجب اختيار تاجر لمرتجع المبيعات' : 'يجب اختيار مورد لمرتجع المشتريات'],
                ]);
            }

            $originalInvoiceId = isset($data['original_invoice_id']) ? (int) $data['original_invoice_id'] : null;
            $originalSalesItemsByItemId = [];
            if ($originalInvoiceId !== null) {
                if ($type === 'sales_return') {
                    $orig = SalesInvoice::query()->with('items')->where('id', $originalInvoiceId)->first();
                    if ($orig === null || (int) $orig->party_id !== $party->id || $orig->status !== 'posted') {
                        throw ValidationException::withMessages([
                            'original_invoice_id' => ['فاتورة البيع الأصلية غير موجودة أو ملغاة أو لا تخص هذا التاجر'],
                        ]);
                    }
                    foreach ($orig->items as $origLine) {
                        $originalSalesItemsByItemId[(int) $origLine->item_id] = $origLine;
                    }
                } else {
                    $orig = PurchaseInvoice::query()->where('id', $originalInvoiceId)->first();
                    if ($orig === null || (int) $orig->party_id !== $party->id || $orig->status !== 'posted') {
                        throw ValidationException::withMessages([
                            'original_invoice_id' => ['فاتورة الشراء الأصلية غير موجودة أو ملغاة أو لا تخص هذا المورد'],
                        ]);
                    }
                }
            }

            $itemIds = array_values(array_unique(array_map(static fn (array $l): int => (int) $l['item_id'], $rawItems)));
            sort($itemIds);
            $lockedItems = Item::query()->whereIn('id', $itemIds)->orderBy('id')->lockForUpdate()->get()->keyBy('id');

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
                $unitPrice = DecimalMath::money((string) $line['unit_price']);
                $lineSub = DecimalMath::mulMoney($qty, $unitPrice);
                if (DecimalMath::exceedsMaxMoney($lineSub)) {
                    throw ValidationException::withMessages(["items.{$idx}.unit_price" => ['إجمالي السطر يتجاوز الحد الأقصى المسموح به']]);
                }

                $condition = $type === 'purchase_return' ? 'good' : (string) ($line['condition'] ?? 'good');

                $unitCost = '0.0000';
                $cogsAmount = '0.00';
                if ($type === 'sales_return') {
                    /** @var SalesInvoiceItem|null $origLine */
                    $origLine = $originalSalesItemsByItemId[$item->id] ?? null;
                    if ($origLine !== null && DecimalMath::isPositive((string) $origLine->quantity)) {
                        $unitCost = DecimalMath::costPerUnit((string) $origLine->cogs_amount, (string) $origLine->quantity);
                    } else {
                        $unitCost = DecimalMath::cost((string) $item->default_cost_price);
                    }
                    $cogsAmount = DecimalMath::mulMoney($qty, $unitCost);
                }

                $prepared[] = [
                    'item' => $item,
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'subtotal' => $lineSub,
                    'unit_cost' => $unitCost,
                    'cogs_amount' => $cogsAmount,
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
                'original_invoice_id' => $originalInvoiceId,
                'return_date' => $returnDate,
                'total_amount' => $totalAmount,
                'refunded_amount' => $refundedAmount,
                'status' => 'posted',
                'notes' => StringNormalizer::nullableTrim($data['notes'] ?? null),
                'created_by' => $userId,
            ]);

            foreach ($prepared as $line) {
                /** @var Item $item */
                $item = $line['item'];
                $itemRow = ReturnItem::query()->create([
                    'return_id' => $doc->id,
                    'item_id' => $item->id,
                    'quantity' => $line['quantity'],
                    'unit_price' => $line['unit_price'],
                    'subtotal' => $line['subtotal'],
                    'unit_cost' => $line['unit_cost'],
                    'cogs_amount' => $line['cogs_amount'],
                    'condition' => $line['condition'],
                ]);

                if ($type === 'sales_return') {
                    $cost = $line['unit_cost'];
                    if ($line['condition'] === 'good') {
                        $lot = $this->stockReceiver->receiveLot(
                            itemId: $item->id,
                            partyId: $party->id,
                            sourceType: 'sales_return',
                            sourceId: $itemRow->id,
                            quantity: $line['quantity'],
                            unitCost: $cost,
                            receivedDate: $returnDate,
                            referenceType: 'return',
                            referenceId: $doc->id,
                            createdBy: $userId,
                            notes: "مرتجع سليم {$returnNumber}",
                        );
                        $itemRow->update(['stock_lot_id' => $lot->id]);
                    } else {
                        $this->stockBuckets->receiveDamaged(
                            itemId: $item->id,
                            quantity: $line['quantity'],
                            unitCost: $cost,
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
                        notes: "مرتجع لمورد {$returnNumber}",
                    );
                }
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
}
