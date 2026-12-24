<?php

declare(strict_types=1);

namespace App\Modules\Payments\Contracts;

use App\Modules\Payments\Models\Payment;

interface PaymentRecorderInterface
{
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
    ): Payment;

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
    ): Payment;

    public function cancelLinkedClearedPayments(
        string $referenceType,
        int $referenceId,
        string $transactionDate,
        string $descriptionPrefix,
        int $createdBy,
        bool $originalWasAddition = false,
    ): void;
}
