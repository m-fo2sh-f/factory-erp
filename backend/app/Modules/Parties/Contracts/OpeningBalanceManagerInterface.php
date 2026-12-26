<?php

declare(strict_types=1);

namespace App\Modules\Parties\Contracts;

use App\Modules\Parties\Models\Party;

interface OpeningBalanceManagerInterface
{
    public function recordInitial(int $partyId, string $openingBalance, ?int $userId, ?string $openingDate = null): void;

    public function replaceBeforeTransactions(Party $lockedParty, string $newOpening, ?int $userId, ?string $openingDate = null): void;
}
