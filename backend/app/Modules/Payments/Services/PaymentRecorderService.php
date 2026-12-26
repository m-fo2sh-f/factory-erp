<?php

declare(strict_types=1);

namespace App\Modules\Payments\Services;

use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Payments\Contracts\PaymentRecorderInterface;
use App\Modules\Payments\Models\Payment;
use App\Support\Math\DecimalMath;
use App\Support\Sequences\NumberSequenceInterface;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class PaymentRecorderService implements PaymentRecorderInterface
{
    public function __construct(
        private readonly NumberSequenceInterface $sequences,
        private readonly PartyLedgerInterface $ledger,
    ) {}

    public function recordClearedPayment(
        int $partyId,
        string $direction,
        string $method,
        string $amount,
        string $paymentDate,
        string $ledgerDescription,
        string $ledgerSide,
        int $createdBy,
        ?string $referenceType = null,
        ?int $referenceId = null,
        ?string $notes = null,
    ): Payment {
        $safeAmount = DecimalMath::money($amount);
        if (! DecimalMath::isPositive($safeAmount)) {
            throw new InvalidArgumentException('مبلغ الدفعة يجب أن يكون أكبر من صفر.');
        }

        if (! in_array($ledgerSide, ['addition', 'deduction'], true)) {
            throw new InvalidArgumentException('اتجاه القيد غير صالح.');
        }

        return DB::transaction(function () use (
            $partyId,
            $direction,
            $method,
            $safeAmount,
            $paymentDate,
            $ledgerDescription,
            $ledgerSide,
            $createdBy,
            $referenceType,
            $referenceId,
            $notes,
        ): Payment {
            $payment = Payment::query()->create([
                'payment_number' => $this->sequences->next('payment', 'PAY', 6),
                'party_id' => $partyId,
                'direction' => $direction,
                'kind' => 'payment',
                'method' => $method,
                'amount' => $safeAmount,
                'status' => 'cleared',
                'payment_date' => $paymentDate,
                'cleared_at' => now(),
                'reference_type' => $referenceType,
                'reference_id' => $referenceId,
                'notes' => $notes,
                'created_by' => $createdBy,
            ]);

            $this->ledger->appendEntry(
                partyId: $partyId,
                entryType: 'payment',
                transactionDate: $paymentDate,
                addition: $ledgerSide === 'addition' ? $safeAmount : '0.00',
                deduction: $ledgerSide === 'deduction' ? $safeAmount : '0.00',
                description: $ledgerDescription,
                referenceType: 'payment',
                referenceId: $payment->id,
                createdBy: $createdBy,
            );

            return $payment;
        });
    }

    public function recordPendingCheque(
        int $partyId,
        string $direction,
        string $amount,
        string $paymentDate,
        string $dueDate,
        int $createdBy,
        ?string $chequeNumber = null,
        ?string $referenceType = null,
        ?int $referenceId = null,
        ?string $notes = null,
    ): Payment {
        $safeAmount = DecimalMath::money($amount);
        if (! DecimalMath::isPositive($safeAmount)) {
            throw new InvalidArgumentException('مبلغ الشيك الآجل يجب أن يكون أكبر من صفر.');
        }

        // Post-dated cheques NEVER alter party_ledger or current_balance until manually cleared!
        return Payment::query()->create([
            'payment_number' => $this->sequences->next('payment', 'PAY', 6),
            'party_id' => $partyId,
            'direction' => $direction,
            'kind' => 'payment',
            'method' => 'cheque',
            'amount' => $safeAmount,
            'cheque_number' => $chequeNumber,
            'due_date' => $dueDate,
            'status' => 'pending',
            'payment_date' => $paymentDate,
            'cleared_at' => null,
            'reference_type' => $referenceType,
            'reference_id' => $referenceId,
            'notes' => $notes,
            'created_by' => $createdBy,
        ]);
    }

    public function cancelLinkedClearedPayments(
        string $referenceType,
        int $referenceId,
        string $transactionDate,
        string $descriptionPrefix,
        int $createdBy,
        bool $originalWasAddition = false,
    ): void {
        DB::transaction(function () use (
            $referenceType,
            $referenceId,
            $transactionDate,
            $descriptionPrefix,
            $createdBy,
            $originalWasAddition,
        ): void {
            // Cancel any pending deferred cheques linked to this invoice (no ledger entry was ever posted)
            Payment::query()
                ->where('reference_type', $referenceType)
                ->where('reference_id', $referenceId)
                ->where('status', 'pending')
                ->orderBy('id')
                ->lockForUpdate()
                ->update(['status' => 'cancelled', 'cancelled_at' => $transactionDate]);

            $payments = Payment::query()
                ->where('reference_type', $referenceType)
                ->where('reference_id', $referenceId)
                ->where('status', 'cleared')
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            foreach ($payments as $payment) {
                $amount = DecimalMath::money((string) $payment->amount);

                $payment->update(['status' => 'cancelled', 'cancelled_at' => $transactionDate]);

                $this->ledger->appendEntry(
                    partyId: (int) $payment->party_id,
                    entryType: 'reversal',
                    transactionDate: $transactionDate,
                    addition: $originalWasAddition ? '0.00' : $amount,
                    deduction: $originalWasAddition ? $amount : '0.00',
                    description: "{$descriptionPrefix} ({$payment->payment_number})",
                    referenceType: 'payment',
                    referenceId: $payment->id,
                    createdBy: $createdBy,
                );
            }
        });
    }
}
