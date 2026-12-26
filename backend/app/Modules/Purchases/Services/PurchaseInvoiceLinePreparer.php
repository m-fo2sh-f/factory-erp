<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Services;

use App\Modules\Catalog\Models\Item;
use App\Support\Math\DecimalMath;
use App\Support\Text\StringNormalizer;
use Illuminate\Validation\ValidationException;

final class PurchaseInvoiceLinePreparer
{
    /**
     * Locks involved items ascending by id and prepares validated net quantities & subtotals.
     *
     * @param  list<array<string, mixed>>  $rawLines
     * @return array{
     *     lines: list<array<string, mixed>>,
     *     subtotals: list<string>,
     *     invoice_subtotal: string,
     *     overrides: list<array{item_id: int, reason: string, after: array<string, mixed>}>
     * }
     */
    public function prepareAndLock(array $rawLines, string $actorRole = 'owner'): array
    {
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
        $overrides = [];

        foreach ($rawLines as $idx => $line) {
            $itemId = (int) $line['item_id'];

            /** @var Item|null $item */
            $item = $lockedItems->get($itemId);

            if ($item === null) {
                throw ValidationException::withMessages([
                    "items.{$idx}.item_id" => ['الصنف المحدد غير موجود'],
                ]);
            }
            if (! $item->is_active) {
                throw ValidationException::withMessages([
                    "items.{$idx}.item_id" => ["الصنف ({$item->name}) موقوف حالياً"],
                ]);
            }
            if (! in_array($item->type, ['fabric', 'supply'], true)) {
                throw ValidationException::withMessages([
                    "items.{$idx}.item_id" => ['لا يمكن شراء منتج تام من فاتورة مورد — المنتجات التامة تُسجل من شاشة التشغيل'],
                ]);
            }

            $gross = DecimalMath::qty((string) $line['gross_quantity']);
            $tare = DecimalMath::qty((string) ($line['tare_weight'] ?? '0.000'));

            if (! DecimalMath::isPositive($gross)) {
                throw ValidationException::withMessages([
                    "items.{$idx}.gross_quantity" => ['الكمية القائمة يجب أن تكون أكبر من صفر'],
                ]);
            }
            if (DecimalMath::gte($tare, $gross)) {
                throw ValidationException::withMessages([
                    "items.{$idx}.tare_weight" => ['وزن الغلاف يجب أن يكون أقل من الوزن القائم'],
                ]);
            }

            $netQty = DecimalMath::subQty($gross, $tare);
            $unitPrice = DecimalMath::money((string) $line['unit_price']);
            $overrideReason = StringNormalizer::nullableTrim($line['override_reason'] ?? null);

            if (! DecimalMath::isPositive($unitPrice)) {
                if ($actorRole !== 'owner' || $overrideReason === null || mb_strlen($overrideReason) < 5) {
                    throw ValidationException::withMessages([
                        "items.{$idx}.unit_price" => ['سعر الوحدة يجب أن يكون أكبر من صفر — إلا بصلاحية صاحب المصنع وسبب موثق (مثل عينة مجانية)'],
                    ]);
                }
                $overrides[] = [
                    'item_id' => $item->id,
                    'reason' => $overrideReason,
                    'after' => ['kind' => 'zero_unit_price', 'quantity' => $netQty, 'unit_price' => $unitPrice],
                ];
            }

            $computedSubtotal = DecimalMath::mulMoney($netQty, $unitPrice);
            $hasCustomSubtotal = isset($line['subtotal']) && trim((string) $line['subtotal']) !== '';
            $lineSubtotal = $hasCustomSubtotal
                ? DecimalMath::money((string) $line['subtotal'])
                : $computedSubtotal;

            if (DecimalMath::isNegative($lineSubtotal)) {
                throw ValidationException::withMessages([
                    "items.{$idx}.subtotal" => ['إجمالي السطر لا يمكن أن يكون سالباً'],
                ]);
            }
            if ($hasCustomSubtotal) {
                $diff = ltrim(DecimalMath::subMoney($lineSubtotal, $computedSubtotal), '-');
                $pctLimit = DecimalMath::mulMoney($computedSubtotal, '0.01');
                $maxAllowedDiff = DecimalMath::gt($pctLimit, '5.00') ? $pctLimit : '5.00';
                if (DecimalMath::gt($diff, $maxAllowedDiff)) {
                    if ($actorRole !== 'owner' || $overrideReason === null || mb_strlen($overrideReason) < 5) {
                        throw ValidationException::withMessages([
                            "items.{$idx}.subtotal" => [
                                "إجمالي السطر ({$lineSubtotal}) لا يطابق الكمية × السعر ({$computedSubtotal}) — يلزم صلاحية صاحب المصنع وسبب موثق لتعديل الإجمالي",
                            ],
                        ]);
                    }
                    $overrides[] = [
                        'item_id' => $item->id,
                        'reason' => $overrideReason,
                        'after' => [
                            'kind' => 'manual_subtotal',
                            'computed' => $computedSubtotal,
                            'submitted' => $lineSubtotal,
                        ],
                    ];
                }
            }
            if (DecimalMath::exceedsMaxMoney($lineSubtotal)) {
                throw ValidationException::withMessages([
                    "items.{$idx}.unit_price" => ['إجمالي السطر يتجاوز الحد الأقصى المسموح به'],
                ]);
            }

            $preparedLines[] = [
                'item_id' => $item->id,
                'rolls_count' => $item->type === 'fabric' && isset($line['rolls_count']) ? (int) $line['rolls_count'] : null,
                'gross_quantity' => $gross,
                'tare_weight' => $tare,
                'quantity' => $netQty,
                'unit_price' => $unitPrice,
                'subtotal' => $lineSubtotal,
            ];
            $lineSubtotals[] = $lineSubtotal;
        }

        return [
            'lines' => $preparedLines,
            'subtotals' => $lineSubtotals,
            'invoice_subtotal' => DecimalMath::sumMoney($lineSubtotals),
            'overrides' => $overrides,
        ];
    }
}
