<?php

declare(strict_types=1);

namespace App\Modules\Parties\Actions;

use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Models\PartyLedgerEntry;
use App\Modules\Parties\Services\OpeningBalanceLedgerWriter;
use App\Support\Math\DecimalMath;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class UpdatePartyAction
{
    public function __construct(
        private readonly OpeningBalanceLedgerWriter $openingWriter,
    ) {}

    /**
     * @param  array{name: string, phone?: ?string, address?: ?string, supplier_category?: ?string, opening_balance?: string|int|null, notes?: ?string, is_active?: bool}  $data
     */
    public function execute(Party $party, array $data, ?int $userId = null): Party
    {
        return DB::transaction(function () use ($party, $data, $userId): Party {
            /** @var Party $locked */
            $locked = Party::query()
                ->where('id', $party->id)
                ->lockForUpdate()
                ->firstOrFail();

            $supplierCategory = $locked->type === 'supplier'
                ? ($data['supplier_category'] ?? $locked->supplier_category ?? 'general')
                : null;

            $locked->update([
                'name' => trim($data['name']),
                'phone' => StringNormalizer::nullableTrim($data['phone'] ?? null),
                'address' => StringNormalizer::nullableTrim($data['address'] ?? null),
                'supplier_category' => $supplierCategory,
                'notes' => StringNormalizer::nullableTrim($data['notes'] ?? null),
                'is_active' => $data['is_active'] ?? $locked->is_active,
            ]);

            if (array_key_exists('opening_balance', $data) && $data['opening_balance'] !== null) {
                $newOpening = DecimalMath::money($data['opening_balance']);
                $oldOpening = DecimalMath::money((string) $locked->opening_balance);

                if (! DecimalMath::eq($newOpening, $oldOpening)) {
                    $this->replaceOpeningBalance($locked, $newOpening, $userId);
                }
            }

            return $locked->refresh();
        });
    }

    private function replaceOpeningBalance(Party $locked, string $newOpening, ?int $userId): void
    {
        $hasTransactions = PartyLedgerEntry::query()
            ->where('party_id', $locked->id)
            ->where('entry_type', '!=', 'opening_balance')
            ->exists();

        if ($hasTransactions) {
            throw ValidationException::withMessages([
                'opening_balance' => ['لا يمكن تعديل رصيد أول المدة بعد وجود فواتير أو دفعات مسجلة على هذا الحساب'],
            ]);
        }

        PartyLedgerEntry::query()
            ->where('party_id', $locked->id)
            ->where('entry_type', 'opening_balance')
            ->delete();

        $locked->update([
            'opening_balance' => $newOpening,
            'current_balance' => '0.00',
        ]);

        $this->openingWriter->record($locked->id, $newOpening, $userId);
    }
}
