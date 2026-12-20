<?php

declare(strict_types=1);

namespace App\Modules\Parties\Controllers;

use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Models\PartyLedgerEntry;
use App\Support\Http\ApiResponse;
use App\Support\Math\DecimalMath;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PartyLedgerStatementController
{
    public function __invoke(Request $request, Party $party): JsonResponse
    {
        $from = is_string($request->query('from')) && $request->query('from') !== '' ? $request->query('from') : null;
        $to = is_string($request->query('to')) && $request->query('to') !== '' ? $request->query('to') : null;

        $openingForPeriod = '0.00';
        if ($from !== null) {
            $beforeRows = PartyLedgerEntry::query()
                ->where('party_id', $party->id)
                ->where('transaction_date', '<', $from)
                ->get(['addition', 'deduction']);
            $beforeAdd = DecimalMath::sumMoney($beforeRows->pluck('addition')->map(static fn (mixed $v): string => (string) $v));
            $beforeDed = DecimalMath::sumMoney($beforeRows->pluck('deduction')->map(static fn (mixed $v): string => (string) $v));
            $openingForPeriod = DecimalMath::subMoney($beforeAdd, $beforeDed);
        }

        $query = PartyLedgerEntry::query()
            ->where('party_id', $party->id)
            ->orderBy('transaction_date')
            ->orderBy('id');

        if ($from !== null) {
            $query->where('transaction_date', '>=', $from);
        }
        if ($to !== null) {
            $query->where('transaction_date', '<=', $to);
        }

        $entries = $query->get();
        $totalAdditions = DecimalMath::sumMoney($entries->pluck('addition')->map(static fn (mixed $v): string => (string) $v));
        $totalDeductions = DecimalMath::sumMoney($entries->pluck('deduction')->map(static fn (mixed $v): string => (string) $v));

        $running = $openingForPeriod;
        $mappedEntries = [];
        foreach ($entries as $row) {
            $add = DecimalMath::money((string) $row->addition);
            $ded = DecimalMath::money((string) $row->deduction);
            $running = DecimalMath::subMoney(DecimalMath::addMoney($running, $add), $ded);

            $mappedEntries[] = [
                'id' => $row->id,
                'transaction_date' => $row->transaction_date->format('Y-m-d'),
                'entry_type' => $row->entry_type,
                'reference_type' => $row->reference_type,
                'reference_id' => $row->reference_id,
                'addition' => $add,
                'deduction' => $ded,
                'balance_after' => $running,
                'description' => $row->description,
            ];
        }

        return ApiResponse::success([
            'party' => [
                'id' => $party->id,
                'name' => $party->name,
                'type' => $party->type,
                'current_balance' => DecimalMath::money((string) $party->current_balance),
            ],
            'from' => $from,
            'to' => $to,
            'opening_balance' => $openingForPeriod,
            'total_additions' => $totalAdditions,
            'total_deductions' => $totalDeductions,
            'closing_balance' => $running,
            'entries' => $mappedEntries,
        ]);
    }
}
