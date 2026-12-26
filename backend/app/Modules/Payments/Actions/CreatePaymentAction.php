<?php

declare(strict_types=1);

namespace App\Modules\Payments\Actions;

use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Models\Payment;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Auth\RoleResolver;
use App\Support\Math\DecimalMath;
use App\Support\Sequences\NumberSequenceInterface;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CreatePaymentAction
{
    public function __construct(
        private readonly NumberSequenceInterface $sequences,
        private readonly PartyLedgerInterface $ledger,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function execute(array $data, int $userId): Payment
    {
        return DB::transaction(function () use ($data, $userId): Payment {
            $party = Party::query()->where('id', (int) $data['party_id'])->lockForUpdate()->first();
            if ($party === null) {
                throw ValidationException::withMessages(['party_id' => ['الحساب المحدد غير موجود']]);
            }

            $amount = DecimalMath::money((string) $data['amount']);
            if (! DecimalMath::isPositive($amount)) {
                throw ValidationException::withMessages(['amount' => ['المبلغ يجب أن يكون أكبر من صفر']]);
            }

            $kind = (string) ($data['kind'] ?? 'payment');
            $method = $kind === 'discount' ? 'discount' : (string) $data['method'];
            if ($kind === 'payment' && $method === 'discount') {
                $kind = 'discount';
            }
            if ($kind === 'discount' && ! RoleResolver::isOwner($userId)) {
                throw ValidationException::withMessages([
                    'method' => ['تسجيل خصم تسوية مسموح لصاحب المصنع فقط'],
                ]);
            }

            $isPendingCheque = $method === 'cheque';
            $dueDate = $isPendingCheque ? ($data['due_date'] ?? null) : null;
            if ($isPendingCheque && ! $dueDate) {
                throw ValidationException::withMessages(['due_date' => ['يرجى تحديد تاريخ استحقاق الشيك']]);
            }

            $paymentDate = (string) $data['payment_date'];
            DatePolicyGuard::assertAllowed($paymentDate, 'payment_date');
            $paymentNumber = $this->sequences->next('payment', 'PAY', 6);
            $direction = $party->type === 'trader' ? 'in' : 'out';
            $notes = StringNormalizer::nullableTrim($data['notes'] ?? null);

            $payment = Payment::query()->create([
                'payment_number' => $paymentNumber,
                'party_id' => $party->id,
                'direction' => $direction,
                'kind' => $kind,
                'method' => $method,
                'amount' => $amount,
                'cheque_number' => $isPendingCheque ? StringNormalizer::nullableTrim($data['cheque_number'] ?? null) : null,
                'due_date' => $dueDate,
                'status' => $isPendingCheque ? 'pending' : 'cleared',
                'payment_date' => $paymentDate,
                'cleared_at' => $isPendingCheque ? null : now(),
                'notes' => $notes,
                'created_by' => $userId,
            ]);

            // Post-dated cheques NEVER alter party_ledger or current_balance until manually cleared!
            if (! $isPendingCheque) {
                $label = match ($method) {
                    'discount' => 'خصم تسوية',
                    'bank' => 'تحويل بنكي',
                    'instapay' => 'إنستاباي',
                    default => 'دفعة نقدي',
                };
                $desc = $notes ? "{$label} {$paymentNumber} — {$notes}" : "{$label} {$paymentNumber}";
                $desc = mb_substr($desc, 0, 255);

                $this->ledger->appendEntry(
                    partyId: $party->id,
                    entryType: $kind === 'discount' ? 'discount' : 'payment',
                    transactionDate: $paymentDate,
                    addition: '0.00',
                    deduction: $amount,
                    description: $desc,
                    referenceType: 'payment',
                    referenceId: $payment->id,
                    createdBy: $userId,
                );
            }

            if ($kind === 'discount') {
                AuditLogger::log(
                    action: 'payment.discount_created',
                    entityType: 'payment',
                    entityId: $payment->id,
                    userId: $userId,
                    reason: $notes,
                    after: ['party_id' => $party->id, 'amount' => $amount],
                );
            }

            return $payment->load('party:id,name,type');
        });
    }
}
