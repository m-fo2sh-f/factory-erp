<?php

declare(strict_types=1);

namespace App\Modules\Parties\Services;

use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Models\PartyLedgerEntry;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class PartyLedgerService implements PartyLedgerInterface
{
    public function appendEntry(
        int $partyId,
        string $entryType,
        string $transactionDate,
        string $addition,
        string $deduction,
        string $description,
        ?string $referenceType = null,
        ?int $referenceId = null,
        ?int $createdBy = null,
    ): PartyLedgerEntry {
        $safeAddition = DecimalMath::money($addition);
        $safeDeduction = DecimalMath::money($deduction);

        if (DecimalMath::isNegative($safeAddition) || DecimalMath::isNegative($safeDeduction)) {
            throw new InvalidArgumentException('قيم الإضافة والتنزيل في كشف الحساب يجب ألا تكون سالبة.');
        }

        if (DecimalMath::isZero($safeAddition) && DecimalMath::isZero($safeDeduction)) {
            throw new InvalidArgumentException('لا يمكن تسجيل سطر في كشف الحساب بقيمة صفر.');
        }

        if (DecimalMath::isPositive($safeAddition) && DecimalMath::isPositive($safeDeduction)) {
            throw new InvalidArgumentException('يجب أن يحتوي سطر كشف الحساب على إضافة أو تنزيل فقط وليس الاثنين معاً.');
        }

        return DB::transaction(function () use (
            $partyId,
            $entryType,
            $transactionDate,
            $safeAddition,
            $safeDeduction,
            $description,
            $referenceType,
            $referenceId,
            $createdBy,
        ): PartyLedgerEntry {
            /** @var Party $party */
            $party = Party::query()
                ->where('id', $partyId)
                ->lockForUpdate()
                ->firstOrFail();

            $increased = DecimalMath::addMoney((string) $party->current_balance, $safeAddition);
            $newBalance = DecimalMath::subMoney($increased, $safeDeduction);

            $party->update([
                'current_balance' => $newBalance,
            ]);

            return PartyLedgerEntry::query()->create([
                'party_id' => $party->id,
                'transaction_date' => $transactionDate,
                'entry_type' => $entryType,
                'reference_type' => $referenceType,
                'reference_id' => $referenceId,
                'addition' => $safeAddition,
                'deduction' => $safeDeduction,
                'balance_after' => $newBalance,
                'description' => trim($description),
                'created_by' => $createdBy,
                'created_at' => now(),
            ]);
        });
    }
}
