<?php

declare(strict_types=1);

namespace App\Modules\Parties\Services;

use App\Modules\Parties\Contracts\OpeningBalanceManagerInterface;
use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Models\PartyLedgerEntry;
use App\Modules\Payments\Models\Payment;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Math\DecimalMath;
use Illuminate\Validation\ValidationException;

final class OpeningBalanceLedgerWriter implements OpeningBalanceManagerInterface
{
    public function __construct(
        private readonly PartyLedgerInterface $ledger,
    ) {}

    public function recordInitial(int $partyId, string $openingBalance, ?int $userId, ?string $openingDate = null): void
    {
        $normalized = DecimalMath::money($openingBalance);
        if (DecimalMath::isZero($normalized)) {
            return;
        }

        $effectiveDate = $openingDate !== null && trim($openingDate) !== ''
            ? trim($openingDate)
            : now()->toDateString();
        DatePolicyGuard::assertAllowed($effectiveDate, 'opening_balance_date');

        if (DecimalMath::isPositive($normalized)) {
            $this->ledger->appendEntry(
                partyId: $partyId,
                entryType: 'opening_balance',
                transactionDate: $effectiveDate,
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
            transactionDate: $effectiveDate,
            addition: '0.00',
            deduction: DecimalMath::subMoney('0.00', $normalized),
            description: $desc,
            referenceType: 'party',
            referenceId: $partyId,
            createdBy: $userId,
        );
    }

    public function replaceBeforeTransactions(Party $lockedParty, string $newOpening, ?int $userId, ?string $openingDate = null): void
    {
        $effectiveDate = $openingDate !== null && trim($openingDate) !== ''
            ? trim($openingDate)
            : now()->toDateString();
        DatePolicyGuard::assertAllowed($effectiveDate, 'opening_balance_date');

        $hasLedgerTransactions = PartyLedgerEntry::query()
            ->where('party_id', $lockedParty->id)
            ->whereNotIn('entry_type', ['opening_balance', 'reversal'])
            ->exists();
        $hasNonOpeningReversal = PartyLedgerEntry::query()
            ->where('party_id', $lockedParty->id)
            ->where('entry_type', 'reversal')
            ->where('reference_type', '!=', 'party')
            ->exists();
        // Pending/bounced/cleared deferred cheques MUST also block modifying opening balance!
        $hasPaymentsOrCheques = Payment::query()
            ->where('party_id', $lockedParty->id)
            ->exists();

        if ($hasLedgerTransactions || $hasNonOpeningReversal || $hasPaymentsOrCheques) {
            throw ValidationException::withMessages([
                'opening_balance' => ['لا يمكن تعديل رصيد أول المدة بعد وجود فواتير أو دفعات أو شيكات معلقة على هذا الحساب'],
            ]);
        }

        $existingOpenings = PartyLedgerEntry::query()
            ->where('party_id', $lockedParty->id)
            ->where('entry_type', 'opening_balance')
            ->orderBy('id')
            ->get();

        // Guard closed period on the existing opening balance entry date!
        foreach ($existingOpenings as $existing) {
            $origDate = substr((string) $existing->transaction_date, 0, 10);
            DatePolicyGuard::assertPeriodOpenForCancel($origDate, 'opening_balance');
        }

        $oldOpening = DecimalMath::money((string) $lockedParty->opening_balance);
        $currentBalance = DecimalMath::money((string) $lockedParty->current_balance);
        $normalized = DecimalMath::money($newOpening);

        // Append-only reversal (NEVER delete historical opening_balance ledger rows!)
        if (! DecimalMath::isZero($currentBalance)) {
            $this->ledger->appendEntry(
                partyId: $lockedParty->id,
                entryType: 'reversal',
                transactionDate: $effectiveDate,
                addition: DecimalMath::isNegative($currentBalance) ? DecimalMath::subMoney('0.00', $currentBalance) : '0.00',
                deduction: DecimalMath::isPositive($currentBalance) ? $currentBalance : '0.00',
                description: 'عكس رصيد أول المدة السابق قبل التعديل',
                referenceType: 'party',
                referenceId: $lockedParty->id,
                createdBy: $userId,
            );
        }

        $lockedParty->update([
            'opening_balance' => $normalized,
        ]);

        $this->recordInitial($lockedParty->id, $normalized, $userId, $effectiveDate);

        AuditLogger::log(
            action: 'party.opening_balance_replaced',
            entityType: 'party',
            entityId: $lockedParty->id,
            userId: $userId,
            reason: 'تعديل رصيد أول المدة بقيد عكسي قبل أي حركات أو شيكات',
            before: ['opening_balance' => $oldOpening],
            after: ['opening_balance' => $normalized, 'opening_balance_date' => $effectiveDate],
        );
    }
}
