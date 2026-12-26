<?php

declare(strict_types=1);

namespace App\Modules\Parties\Actions;

use App\Modules\Parties\Contracts\OpeningBalanceManagerInterface;
use App\Modules\Parties\Models\Party;
use App\Support\Auth\RoleResolver;
use App\Support\Math\DecimalMath;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class UpdatePartyAction
{
    public function __construct(
        private readonly OpeningBalanceManagerInterface $openingManager,
    ) {}

    /**
     * @param  array{name: string, phone?: ?string, address?: ?string, supplier_category?: ?string, opening_balance?: ?string, notes?: ?string, is_active?: bool}  $data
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

            if (array_key_exists('opening_balance', $data) && StringNormalizer::nullableTrim($data['opening_balance']) !== null) {
                $newOpening = DecimalMath::money((string) $data['opening_balance']);
                $oldOpening = DecimalMath::money((string) $locked->opening_balance);

                if (! DecimalMath::eq($newOpening, $oldOpening)) {
                    if ($userId === null || ! RoleResolver::isOwner($userId)) {
                        throw ValidationException::withMessages([
                            'opening_balance' => ['تعديل رصيد أول المدة مسموح لصاحب المصنع فقط'],
                        ]);
                    }
                    $openingDate = isset($data['opening_balance_date']) && trim((string) $data['opening_balance_date']) !== ''
                        ? trim((string) $data['opening_balance_date'])
                        : null;
                    $this->openingManager->replaceBeforeTransactions($locked, $newOpening, $userId, $openingDate);
                }
            }

            return $locked->refresh();
        });
    }
}
