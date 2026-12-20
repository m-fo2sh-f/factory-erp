<?php

declare(strict_types=1);

namespace App\Modules\Purchases\Services;

use App\Support\Math\DecimalMath;

final class PurchaseDiscountAllocator
{
    /**
     * Cumulative proportional target-total allocation:
     * mathematically guarantees 0 <= effective_i <= subtotal_i and SUM(effective_i) === totalAmount.
     *
     * @param  list<string>  $lineSubtotals
     * @return list<string>
     */
    public function allocateNetLineCosts(array $lineSubtotals, string $invoiceSubtotal, string $discount): array
    {
        $safeDiscount = DecimalMath::money($discount);
        $count = count($lineSubtotals);

        if ($count === 0) {
            return [];
        }

        if (DecimalMath::isZero($safeDiscount)) {
            return array_map(static fn (string $val): string => DecimalMath::money($val), $lineSubtotals);
        }

        $safeInvoiceSubtotal = DecimalMath::money($invoiceSubtotal);
        $targetTotal = DecimalMath::subMoney($safeInvoiceSubtotal, $safeDiscount);
        if (DecimalMath::isNegative($targetTotal)) {
            $targetTotal = '0.00';
        }

        $runningSubtotal = '0.00';
        $prevTargetCum = '0.00';
        $result = [];

        foreach ($lineSubtotals as $idx => $rawSubtotal) {
            $lineSubtotal = DecimalMath::money($rawSubtotal);
            $runningSubtotal = DecimalMath::addMoney($runningSubtotal, $lineSubtotal);

            if ($idx === $count - 1) {
                $targetCum = $targetTotal;
            } else {
                $ratio = DecimalMath::div($runningSubtotal, $safeInvoiceSubtotal, 12);
                $targetCum = DecimalMath::mulMoney($targetTotal, $ratio);
            }

            $effective = DecimalMath::subMoney($targetCum, $prevTargetCum);
            $prevTargetCum = $targetCum;
            $result[] = $effective;
        }

        return $result;
    }
}
