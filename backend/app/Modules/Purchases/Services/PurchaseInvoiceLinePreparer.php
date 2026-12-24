<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Services;

use App\Modules\Catalog\Models\Item;
use App\Support\Math\DecimalMath;
use Illuminate\Validation\ValidationException;

final class PurchaseInvoiceLinePreparer
{
    /**
     * Locks involved items ascending by id and prepares validated net quantities & subtotals.
     *
     * @param  list<array<string, mixed>>  $rawLines
     * @return array{lines: list<array<string, mixed>>, subtotals: list<string>, invoice_subtotal: string}
     */
    public function prepareAndLock(array $rawLines): array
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
            $hasCustomSubtotal = isset($line['subtotal']) && trim((string) $line['subtotal']) !== '';
            $lineSubtotal = $hasCustomSubtotal
                ? DecimalMath::money((string) $line['subtotal'])
                : DecimalMath::mulMoney($netQty, $unitPrice);

            if (DecimalMath::isNegative($lineSubtotal)) {
                throw ValidationException::withMessages([
                    "items.{$idx}.subtotal" => ['إجمالي السطر لا يمكن أن يكون سالباً'],
                ]);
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
        ];
    }
}
