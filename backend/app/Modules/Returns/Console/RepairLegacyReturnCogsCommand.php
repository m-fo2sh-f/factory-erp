<?php

declare(strict_types=1);

namespace App\Modules\Returns\Console;

use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Inventory\Models\StockLot;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Returns\Models\ReturnItem;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Math\DecimalMath;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Safe single-document historical repair CLI for pre-v1.1.0 unlinked good-condition sales returns.
 * Defaults STRICTLY to read-only dry-run; --apply enforces single --return-number, lockForUpdate,
 * idempotency (rejects already repaired), unconsumed lot check, and open period guard!
 */
final class RepairLegacyReturnCogsCommand extends Command
{
    protected $signature = 'returns:repair-legacy-cogs
        {--factory=factory_1 : Factory key}
        {--return-number= : Target return number (REQUIRED for --apply, e.g. SRT-000001)}
        {--unit-cost= : Verified documented unit cost for single-line return}
        {--line-costs= : Per-line verified costs formatted as line_id:cost,line_id:cost}
        {--reason= : Audit reason (min 10 chars, required for --apply)}
        {--backup-confirmed : Explicit confirmation that a verified backup exists before --apply}
        {--apply : Apply changes (omit for read-only dry-run)}';

    protected $description = 'Dry-run or apply atomic whole-document unit-cost repair for a single legacy zero-cost sales return.';

    public function handle(
        FactoryRegistryInterface $registry,
        FactoryConnectionSwitcherInterface $switcher,
    ): int {
        $factory = (string) $this->option('factory');
        if (! $registry->isValidKey($factory)) {
            $this->error("Invalid factory key: {$factory}");

            return self::FAILURE;
        }
        $switcher->useFactory($factory);

        $apply = (bool) $this->option('apply');
        $targetNum = trim((string) ($this->option('return-number') ?? ''));
        $unitCostArg = $this->option('unit-cost');
        $lineCostsRaw = trim((string) ($this->option('line-costs') ?? ''));
        $reason = trim((string) ($this->option('reason') ?? ''));

        /** @var array<int, string> $perLineCosts */
        $perLineCosts = [];
        if ($lineCostsRaw !== '') {
            foreach (explode(',', $lineCostsRaw) as $pair) {
                $parts = array_map('trim', explode(':', $pair));
                if (count($parts) !== 2 || ! ctype_digit($parts[0]) || ! DecimalMath::isPositive(DecimalMath::cost($parts[1]))) {
                    $this->error("Invalid --line-costs entry: {$pair} (expected line_id:positive_cost)");

                    return self::FAILURE;
                }
                $perLineCosts[(int) $parts[0]] = DecimalMath::cost($parts[1]);
            }
        }

        if ($apply) {
            if ($targetNum === '') {
                $this->error('--apply REQUIRES an explicit single --return-number (bulk blind apply is forbidden).');

                return self::FAILURE;
            }
            if ($perLineCosts === [] && (! is_string($unitCostArg) || ! DecimalMath::isPositive(DecimalMath::cost($unitCostArg)))) {
                $this->error('--apply requires a positive --unit-cost (single line) or --line-costs=id:cost,...');

                return self::FAILURE;
            }
            if (mb_strlen($reason) < 10) {
                $this->error('--apply requires --reason with at least 10 characters.');

                return self::FAILURE;
            }
            if (! $this->option('backup-confirmed')) {
                $this->error('--apply requires --backup-confirmed after taking a verified backup.');

                return self::FAILURE;
            }
        }

        $query = ReturnDocument::query()
            ->with('items.item:id,name')
            ->where('type', 'sales_return')
            ->where('status', 'posted')
            ->whereNull('original_invoice_id');
        if ($targetNum !== '') {
            $query->where('return_number', $targetNum);
        }

        $docs = $query->orderBy('id')->get();
        if ($docs->isEmpty()) {
            $this->info('No legacy unlinked posted sales returns found.');

            return self::SUCCESS;
        }

        $this->line($apply ? '=== APPLY MODE (WHOLE-DOCUMENT ATOMIC TRANSACTION) ===' : '=== DRY-RUN MODE (READ-ONLY) ===');

        foreach ($docs as $doc) {
            if (! $apply) {
                foreach ($doc->items as $line) {
                    /** @var ReturnItem $line */
                    $lot = $line->stock_lot_id !== null
                        ? StockLot::query()->find($line->stock_lot_id)
                        : StockLot::query()->where('source_type', 'sales_return')->where('source_id', $line->id)->first();
                    $oldCost = DecimalMath::cost((string) $line->unit_cost);
                    $oldCogs = DecimalMath::money((string) $line->cogs_amount);
                    $oldLotCost = $lot !== null ? DecimalMath::cost((string) $lot->unit_cost) : 'MISSING';
                    $suggestedCost = $perLineCosts[$line->id]
                        ?? (is_string($unitCostArg) && $unitCostArg !== '' ? DecimalMath::cost($unitCostArg) : $this->suggestProductionCost((int) $line->item_id));
                    $newCogs = $suggestedCost !== null && $line->condition === 'good'
                        ? DecimalMath::mulMoney((string) $line->quantity, $suggestedCost)
                        : $oldCogs;
                    $this->line("Return {$doc->return_number} | Line #{$line->id} ({$line->item->name}, qty={$line->quantity}, cond={$line->condition}):");
                    $this->line("  BEFORE: unit_cost={$oldCost}, cogs_amount={$oldCogs}, lot_id=".($lot?->id ?? 'MISSING')." lot_cost={$oldLotCost}");
                    $this->line('  AFTER : unit_cost='.($suggestedCost ?? 'UNKNOWN').", cogs_amount={$newCogs}, delta_profit=+".DecimalMath::subMoney($newCogs, $oldCogs));
                }

                continue;
            }

            // Whole-document atomic transaction: ALL eligible lines succeed together or NONE mutate!
            $exit = DB::transaction(function () use ($doc, $perLineCosts, $unitCostArg, $reason): int {
                $lockedDoc = ReturnDocument::query()->whereKey($doc->id)->lockForUpdate()->firstOrFail();
                if ($lockedDoc->status !== 'posted' || $lockedDoc->original_invoice_id !== null) {
                    $this->error("REFUSED: Return {$lockedDoc->return_number} is no longer a posted legacy return.");

                    return self::FAILURE;
                }
                DatePolicyGuard::assertPeriodOpenForCancel($lockedDoc->return_date->format('Y-m-d'), 'return_date');

                $lockedLines = ReturnItem::query()
                    ->where('return_id', $lockedDoc->id)
                    ->where('condition', 'good')
                    ->orderBy('id')
                    ->lockForUpdate()
                    ->get();

                if ($lockedLines->isEmpty()) {
                    $this->error("REFUSED: Return {$lockedDoc->return_number} has no good-condition lines eligible for COGS repair.");

                    return self::FAILURE;
                }

                if ($perLineCosts === [] && $lockedLines->count() > 1) {
                    $this->error("REFUSED: Return {$lockedDoc->return_number} has {$lockedLines->count()} good lines — use --line-costs=line_id:cost,... instead of one shared --unit-cost.");

                    return self::FAILURE;
                }

                $alreadyAllRepaired = $lockedLines->every(static fn (ReturnItem $l): bool => $l->cost_source === 'legacy_repaired');
                if ($alreadyAllRepaired) {
                    $this->info("IDEMPOTENT: Return {$lockedDoc->return_number} was already completely repaired (no changes made).");

                    return self::SUCCESS;
                }

                $planned = [];
                foreach ($lockedLines as $lockedLine) {
                    if ($lockedLine->cost_source === 'legacy_repaired') {
                        continue;
                    }
                    // Strictly restrict eligibility to TRUE zero-cost legacy lines!
                    if (! DecimalMath::isZero((string) $lockedLine->unit_cost) || ! DecimalMath::isZero((string) $lockedLine->cogs_amount)) {
                        $this->error("REFUSED: Line #{$lockedLine->id} is NOT zero-cost (unit_cost={$lockedLine->unit_cost}, cogs={$lockedLine->cogs_amount}).");

                        return self::FAILURE;
                    }
                    $targetCost = $perLineCosts[$lockedLine->id]
                        ?? (is_string($unitCostArg) && $unitCostArg !== '' ? DecimalMath::cost($unitCostArg) : null);
                    if ($targetCost === null || ! DecimalMath::isPositive($targetCost)) {
                        $this->error("REFUSED: Missing positive target cost for line #{$lockedLine->id}.");

                        return self::FAILURE;
                    }
                    $lockedLot = $lockedLine->stock_lot_id !== null
                        ? StockLot::query()->whereKey($lockedLine->stock_lot_id)->lockForUpdate()->first()
                        : StockLot::query()->where('source_type', 'sales_return')->where('source_id', $lockedLine->id)->lockForUpdate()->first();
                    if ($lockedLot === null) {
                        $this->error("REFUSED: Missing StockLot for line #{$lockedLine->id} — cannot repair COGS without updating its stock lot.");

                        return self::FAILURE;
                    }
                    if (DecimalMath::lt((string) $lockedLot->remaining_qty, (string) $lockedLot->initial_qty)) {
                        $this->error("REFUSED: Stock lot #{$lockedLot->id} has already been partially consumed.");

                        return self::FAILURE;
                    }
                    $planned[] = [
                        'line' => $lockedLine,
                        'lot' => $lockedLot,
                        'new_cost' => $targetCost,
                        'new_cogs' => DecimalMath::mulMoney((string) $lockedLine->quantity, $targetCost),
                    ];
                }

                foreach ($planned as $entry) {
                    /** @var ReturnItem $lockedLine */
                    $lockedLine = $entry['line'];
                    /** @var StockLot $lockedLot */
                    $lockedLot = $entry['lot'];
                    $oldCost = DecimalMath::cost((string) $lockedLine->unit_cost);
                    $oldCogs = DecimalMath::money((string) $lockedLine->cogs_amount);
                    $oldLotCost = DecimalMath::cost((string) $lockedLot->unit_cost);

                    $lockedLine->update([
                        'unit_cost' => $entry['new_cost'],
                        'cogs_amount' => $entry['new_cogs'],
                        'cost_source' => 'legacy_repaired',
                        'override_reason' => $reason,
                    ]);
                    $lockedLot->update(['unit_cost' => $entry['new_cost']]);

                    AuditLogger::log(
                        action: 'return.legacy_cogs_repaired',
                        entityType: 'return_item',
                        entityId: $lockedLine->id,
                        userId: null,
                        reason: $reason,
                        before: ['unit_cost' => $oldCost, 'cogs_amount' => $oldCogs, 'lot_cost' => $oldLotCost],
                        after: ['unit_cost' => $entry['new_cost'], 'cogs_amount' => $entry['new_cogs'], 'lot_cost' => $entry['new_cost']],
                    );
                }

                $this->info("APPLIED atomic repair on {$lockedDoc->return_number} (".count($planned).' line(s)).');

                return self::SUCCESS;
            });

            if ($exit !== self::SUCCESS) {
                return $exit;
            }
        }

        return self::SUCCESS;
    }

    private function suggestProductionCost(int $itemId): ?string
    {
        $prodLot = StockLot::query()
            ->where('item_id', $itemId)
            ->where('source_type', 'production')
            ->where('unit_cost', '>', 0)
            ->orderByDesc('id')
            ->first();

        return $prodLot !== null ? DecimalMath::cost((string) $prodLot->unit_cost) : null;
    }
}
