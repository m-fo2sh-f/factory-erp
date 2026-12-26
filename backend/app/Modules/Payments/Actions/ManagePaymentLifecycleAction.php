<?php

declare(strict_types=1);

namespace App\Modules\Payments\Actions;

use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Models\Payment;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class ManagePaymentLifecycleAction
{
    public function __construct(
        private readonly PartyLedgerInterface $ledger,
    ) {}

    public function clearCheque(int $paymentId, int $userId): Payment
    {
        return DB::transaction(function () use ($paymentId, $userId): Payment {
            $meta = Payment::query()->select(['id', 'party_id'])->findOrFail($paymentId);
            // Lock order: parties -> payments
            Party::query()->where('id', $meta->party_id)->lockForUpdate()->firstOrFail();
            $payment = Payment::query()->where('id', $paymentId)->lockForUpdate()->firstOrFail();

            if ($payment->method !== 'cheque' || $payment->status !== 'pending') {
                throw ValidationException::withMessages(['payment' => ['هذا السند ليس شيكاً معلقاً قابلاً للتحصيل']]);
            }

            $today = now()->toDateString();
            DatePolicyGuard::assertPeriodOpenForCancel($today, 'payment');
            $amount = DecimalMath::money((string) $payment->amount);

            $payment->update([
                'status' => 'cleared',
                'cleared_at' => now(),
            ]);

            $chequeLabel = $payment->cheque_number ? "شيك رقم {$payment->cheque_number}" : 'شيك آجل';
            $this->ledger->appendEntry(
                partyId: (int) $payment->party_id,
                entryType: 'payment',
                transactionDate: $today,
                addition: '0.00',
                deduction: $amount,
                description: "تحصيل {$chequeLabel} ({$payment->payment_number})",
                referenceType: 'payment',
                referenceId: $payment->id,
                createdBy: $userId,
            );

            AuditLogger::log(
                action: 'payment.cheque_cleared',
                entityType: 'payment',
                entityId: $payment->id,
                userId: $userId,
                after: ['payment_number' => $payment->payment_number, 'amount' => $amount, 'cleared_date' => $today],
            );

            return $payment->load('party:id,name,type');
        });
    }

    public function bounceCheque(int $paymentId): Payment
    {
        return DB::transaction(function () use ($paymentId): Payment {
            $meta = Payment::query()->select(['id', 'party_id'])->findOrFail($paymentId);
            Party::query()->where('id', $meta->party_id)->lockForUpdate()->firstOrFail();
            $payment = Payment::query()->where('id', $paymentId)->lockForUpdate()->firstOrFail();

            if ($payment->method !== 'cheque' || $payment->status !== 'pending') {
                throw ValidationException::withMessages(['payment' => ['هذا السند ليس شيكاً معلقاً']]);
            }

            $payment->update(['status' => 'bounced']);

            AuditLogger::log(
                action: 'payment.cheque_bounced',
                entityType: 'payment',
                entityId: $payment->id,
                userId: null,
                after: ['payment_number' => $payment->payment_number, 'amount' => (string) $payment->amount],
            );

            return $payment->load('party:id,name,type');
        });
    }

    public function cancelPayment(int $paymentId, int $userId): Payment
    {
        return DB::transaction(function () use ($paymentId, $userId): Payment {
            $meta = Payment::query()->select(['id', 'party_id'])->findOrFail($paymentId);
            // Lock order: parties -> payments
            Party::query()->where('id', $meta->party_id)->lockForUpdate()->firstOrFail();
            $payment = Payment::query()->where('id', $paymentId)->lockForUpdate()->firstOrFail();

            if ($payment->reference_type !== null) {
                throw ValidationException::withMessages([
                    'payment' => ['لا يمكن إلغاء دفعة مرتبطة بفاتورة أو مرتجع مباشرة — ألغِ الفاتورة الأصلية بدلاً من ذلك'],
                ]);
            }

            if ($payment->status === 'cancelled' || $payment->status === 'bounced') {
                throw ValidationException::withMessages(['payment' => ['لا يمكن إلغاء هذا السند في حالته الحالية']]);
            }

            $wasCleared = $payment->status === 'cleared';
            $today = now()->toDateString();
            if ($wasCleared) {
                DatePolicyGuard::assertPeriodOpenForCancel($payment->payment_date->format('Y-m-d'), 'payment');
                DatePolicyGuard::assertAllowed($today, 'payment');
            }
            $payment->update([
                'status' => 'cancelled',
                'cancelled_at' => $today,
            ]);

            if ($wasCleared) {
                $this->ledger->appendEntry(
                    partyId: (int) $payment->party_id,
                    entryType: 'reversal',
                    transactionDate: $today,
                    addition: DecimalMath::money((string) $payment->amount),
                    deduction: '0.00',
                    description: "إلغاء سند {$payment->payment_number}",
                    referenceType: 'payment',
                    referenceId: $payment->id,
                    createdBy: $userId,
                );
            }

            AuditLogger::log(
                action: 'payment.cancelled',
                entityType: 'payment',
                entityId: $payment->id,
                userId: $userId,
                reason: "إلغاء سند {$payment->payment_number}",
            );

            return $payment->load('party:id,name,type');
        });
    }
}
