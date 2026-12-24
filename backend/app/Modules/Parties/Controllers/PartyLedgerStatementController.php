<?php

declare(strict_types=1);

namespace App\Modules\Parties\Controllers;

use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Models\PartyLedgerEntry;
use App\Modules\Parties\Services\PartyLedgerDetailsEnricher;
use App\Support\Http\ApiResponse;
use App\Support\Math\DecimalMath;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PartyLedgerStatementController
{
    public function __construct(
        private readonly PartyLedgerDetailsEnricher $enricher,
    ) {}

    public function __invoke(Request $request, Party $party): JsonResponse
    {
        $validated = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ], [
            'from.date_format' => 'صيغة تاريخ البداية غير صحيحة',
            'to.date_format' => 'صيغة تاريخ النهاية غير صحيحة',
            'to.after_or_equal' => 'تاريخ النهاية يجب أن يكون بعد أو يساوي تاريخ البداية',
        ]);

        $from = isset($validated['from']) && $validated['from'] !== '' ? (string) $validated['from'] : null;
        $to = isset($validated['to']) && $validated['to'] !== '' ? (string) $validated['to'] : null;

        $openingForPeriod = '0.00';
        if ($from !== null) {
            // Always fold opening_balance entries into the starting balance regardless of creation date.
            $before = PartyLedgerEntry::query()
                ->where('party_id', $party->id)
                ->where(static function ($q) use ($from): void {
                    $q->where('transaction_date', '<', $from)
                        ->orWhere('entry_type', 'opening_balance');
                })
                ->selectRaw('COALESCE(SUM(addition), 0) AS total_add, COALESCE(SUM(deduction), 0) AS total_ded')
                ->first();
            $beforeAdd = DecimalMath::money((string) ($before?->total_add ?? '0'));
            $beforeDed = DecimalMath::money((string) ($before?->total_ded ?? '0'));
            $openingForPeriod = DecimalMath::subMoney($beforeAdd, $beforeDed);
        }

        $query = PartyLedgerEntry::query()
            ->where('party_id', $party->id)
            ->orderBy('transaction_date')
            ->orderBy('id');

        if ($from !== null) {
            $query->where('transaction_date', '>=', $from)
                ->where('entry_type', '!=', 'opening_balance');
        }
        if ($to !== null) {
            $query->where('transaction_date', '<=', $to);
        }

        $entries = $query->get();
        $enrichedById = $this->enricher->enrich($entries);
        $totalAdditions = DecimalMath::sumMoney($entries->pluck('addition')->map(static fn (mixed $v): string => (string) $v));
        $totalDeductions = DecimalMath::sumMoney($entries->pluck('deduction')->map(static fn (mixed $v): string => (string) $v));

        $running = $openingForPeriod;
        $mappedEntries = [];
        foreach ($entries as $row) {
            $add = DecimalMath::money((string) $row->addition);
            $ded = DecimalMath::money((string) $row->deduction);
            $running = DecimalMath::subMoney(DecimalMath::addMoney($running, $add), $ded);
            $details = $enrichedById[(int) $row->id] ?? [
                'reference_number' => null,
                'lines' => [],
                'payment_meta' => null,
            ];

            $mappedEntries[] = [
                'id' => $row->id,
                'transaction_date' => $row->transaction_date->format('Y-m-d'),
                'entry_type' => $row->entry_type,
                'reference_type' => $row->reference_type,
                'reference_id' => $row->reference_id,
                'reference_number' => $details['reference_number'],
                'addition' => $add,
                'deduction' => $ded,
                'balance_after' => $running,
                'description' => $row->description,
                'lines' => $details['lines'],
                'payment_meta' => $details['payment_meta'],
            ];
        }

        return ApiResponse::success([
            'party' => [
                'id' => $party->id,
                'name' => $party->name,
                'phone' => $party->phone,
                'type' => $party->type,
                'current_balance' => DecimalMath::money((string) $party->current_balance),
            ],
            'from' => $from,
            'to' => $to,
            'opening_balance' => $openingForPeriod,
            'total_additions' => $totalAdditions,
            'total_deductions' => $totalDeductions,
            'closing_balance' => $running,
            'entries' => array_reverse($mappedEntries),
        ]);
    }
}
