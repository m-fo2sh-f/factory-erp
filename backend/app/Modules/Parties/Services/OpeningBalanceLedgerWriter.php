<?php

declare(strict_types=1);

namespace App\Modules\Parties\Services;

use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Support\Math\DecimalMath;

final class OpeningBalanceLedgerWriter
{
    public function __construct(
        private readonly PartyLedgerInterface $ledger,
    ) {}

    public function record(int $partyId, string $openingBalance, ?int $userId): void
    {
        $normalized = DecimalMath::money($openingBalance);
        if (DecimalMath::isZero($normalized)) {
            return;
        }

        $today = now()->toDateString();

        if (DecimalMath::isPositive($normalized)) {
            $this->ledger->appendEntry(
                partyId: $partyId,
                entryType: 'opening_balance',
                transactionDate: $today,
                addition: $normalized,
                deduction: '0.00',
                description: 'رصيد أول المدة',
                referenceType: 'party',
                referenceId: $partyId,
                createdBy: $userId,
            );

            return;
        }

        $this->ledger->appendEntry(
            partyId: $partyId,
            entryType: 'opening_balance',
            transactionDate: $today,
            addition: '0.00',
            deduction: DecimalMath::subMoney('0.00', $normalized),
            description: 'رصيد أول المدة (دائن)',
            referenceType: 'party',
            referenceId: $partyId,
            createdBy: $userId,
        );
    }
}
