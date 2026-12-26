<?php

declare(strict_types=1);

namespace App\Modules\Parties\Actions;

use App\Modules\Parties\Contracts\OpeningBalanceManagerInterface;
use App\Modules\Parties\Models\Party;
use App\Support\Audit\AuditLogger;
use App\Support\Auth\RoleResolver;
use App\Support\Math\DecimalMath;
use App\Support\Text\StringNormalizer;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CreatePartyAction
{
    public function __construct(
        private readonly OpeningBalanceManagerInterface $openingManager,
    ) {}

    /**
     * @param  array{name: string, phone?: ?string, address?: ?string, type: string, supplier_category?: ?string, opening_balance?: ?string, notes?: ?string, is_active?: bool}  $data
     */
    public function execute(array $data, ?int $userId = null): Party
    {
        $openingBalance = DecimalMath::money(StringNormalizer::nullableTrim($data['opening_balance'] ?? null) ?? '0.00');
        if (! DecimalMath::isZero($openingBalance) && ($userId === null || ! RoleResolver::isOwner($userId))) {
            throw ValidationException::withMessages([
                'opening_balance' => ['تسجيل رصيد أول المدة مسموح لصاحب المصنع فقط'],
            ]);
        }
        $type = $data['type'];
        $supplierCategory = $type === 'supplier'
            ? ($data['supplier_category'] ?? 'general')
            : null;

        return DB::transaction(function () use ($data, $openingBalance, $type, $supplierCategory, $userId): Party {
            $cleanName = trim($data['name']);
            $openingDate = isset($data['opening_balance_date']) && trim((string) $data['opening_balance_date']) !== ''
                ? trim((string) $data['opening_balance_date'])
                : null;

            $duplicate = Party::query()
                ->where('type', $type)
                ->whereRaw('LOWER(TRIM(name)) = ?', [mb_strtolower($cleanName)])
                ->lockForUpdate()
                ->exists();
            if ($duplicate) {
                throw ValidationException::withMessages([
                    'name' => ['يوجد حساب مسجل مسبقاً بنفس الاسم والنوع — استخدم البحث بدلاً من تكرار الحساب'],
                ]);
            }

            $party = Party::query()->create([
                'name' => $cleanName,
                'phone' => StringNormalizer::nullableTrim($data['phone'] ?? null),
                'address' => StringNormalizer::nullableTrim($data['address'] ?? null),
                'type' => $type,
                'supplier_category' => $supplierCategory,
                'opening_balance' => $openingBalance,
                'current_balance' => '0.00',
                'notes' => StringNormalizer::nullableTrim($data['notes'] ?? null),
                'is_active' => $data['is_active'] ?? true,
            ]);

            $this->openingManager->recordInitial($party->id, $openingBalance, $userId, $openingDate);

            AuditLogger::log(
                action: DecimalMath::isZero($openingBalance) ? 'party.created' : 'party.opening_balance_created',
                entityType: 'party',
                entityId: $party->id,
                userId: $userId,
                reason: DecimalMath::isZero($openingBalance) ? 'إنشاء حساب جديد' : 'رصيد أول المدة عند إنشاء الحساب',
                after: [
                    'name' => $cleanName,
                    'opening_balance' => $openingBalance,
                    'opening_balance_date' => $openingDate,
                    'type' => $type,
                ],
            );

            return $party->refresh();
        });
    }
}
