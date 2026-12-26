<?php

declare(strict_types=1);

namespace App\Modules\Parties\Services;

use App\Modules\Parties\Contracts\OpeningBalanceManagerInterface;
use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Models\PartyLedgerEntry;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Math\DecimalMath;
use Illuminate\Validation\ValidationException;

final class OpeningBalanceLedgerWriter implements OpeningBalanceManagerInterface
{
    public function __construct(
        private readonly PartyLedgerInterface $ledger,
    ) {}

    public function recordInitial(int $partyId, string $openingBalance, ?int $userId): void
    {
        $normalized = DecimalMath::money($openingBalance);
        if (DecimalMath::isZero($normalized)) {
            return;
        }

        $today = now()->toDateString();
        DatePolicyGuard::assertAllowed($today, 'opening_balance');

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

        $desc = 'رصيد أول المدة (دائن)';
        $partyType = Party::query()->whereKey($partyId)->value('type');
        if ($partyType === 'supplier') {
            $desc = 'رصيد أول المدة (رصيد دائن للمصنع)';
        }

        $this->ledger->appendEntry(
            partyId: $partyId,
            entryType: 'opening_balance',
            transactionDate: $today,
            addition: '0.00',
            deduction: DecimalMath::subMoney('0.00', $normalized),
            description: $desc,
            referenceType: 'party',
            referenceId: $partyId,
            createdBy: $userId,
        );
    }

    public function replaceBeforeTransactions(Party $lockedParty, string $newOpening, ?int $userId): void
    {
        DatePolicyGuard::assertAllowed(now()->toDateString(), 'opening_balance');

        $hasTransactions = PartyLedgerEntry::query()
            ->where('party_id', $lockedParty->id)
            ->where('entry_type', '!=', 'opening_balance')
            ->exists();

        if ($hasTransactions) {
            throw ValidationException::withMessages([
                'opening_balance' => ['لا يمكن تعديل رصيد أول المدة بعد وجود فواتير أو دفعات مسجلة على هذا الحساب'],
            ]);
        }

        $oldOpening = DecimalMath::money((string) $lockedParty->opening_balance);

        PartyLedgerEntry::query()
            ->where('party_id', $lockedParty->id)
            ->where('entry_type', 'opening_balance')
            ->delete();

        $normalized = DecimalMath::money($newOpening);
        $lockedParty->update([
            'opening_balance' => $normalized,
            'current_balance' => '0.00',
        ]);

        $this->recordInitial($lockedParty->id, $normalized, $userId);

        AuditLogger::log(
            action: 'party.opening_balance_replaced',
            entityType: 'party',
            entityId: $lockedParty->id,
            userId: $userId,
            reason: 'تعديل رصيد أول المدة قبل أي حركات مسجلة',
            before: ['opening_balance' => $oldOpening],
            after: ['opening_balance' => $normalized],
        );
    }
}
