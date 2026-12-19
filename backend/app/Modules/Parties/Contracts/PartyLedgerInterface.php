<?php

declare(strict_types=1);

namespace App\Modules\Parties\Contracts;

use App\Modules\Parties\Models\PartyLedgerEntry;

interface PartyLedgerInterface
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
    ): PartyLedgerEntry;
}
