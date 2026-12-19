<?php

declare(strict_types=1);

namespace App\Modules\Parties\Actions;

use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Services\OpeningBalanceLedgerWriter;
use App\Support\Math\DecimalMath;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;

final class CreatePartyAction
{
    public function __construct(
        private readonly OpeningBalanceLedgerWriter $openingWriter,
    ) {}

    /**
     * @param  array{name: string, phone?: ?string, address?: ?string, type: string, supplier_category?: ?string, opening_balance?: string|int|null, notes?: ?string, is_active?: bool}  $data
     */
    public function execute(array $data, ?int $userId = null): Party
    {
        $openingBalance = DecimalMath::money($data['opening_balance'] ?? '0.00');
        $type = $data['type'];
        $supplierCategory = $type === 'supplier'
            ? ($data['supplier_category'] ?? 'general')
            : null;

        return DB::transaction(function () use ($data, $openingBalance, $type, $supplierCategory, $userId): Party {
            $party = Party::query()->create([
                'name' => trim($data['name']),
                'phone' => StringNormalizer::nullableTrim($data['phone'] ?? null),
                'address' => StringNormalizer::nullableTrim($data['address'] ?? null),
                'type' => $type,
                'supplier_category' => $supplierCategory,
                'opening_balance' => $openingBalance,
                'current_balance' => '0.00',
                'notes' => StringNormalizer::nullableTrim($data['notes'] ?? null),
                'is_active' => $data['is_active'] ?? true,
            ]);

            $this->openingWriter->record($party->id, $openingBalance, $userId);

            return $party->refresh();
        });
    }
}
