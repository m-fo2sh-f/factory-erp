<?php

declare(strict_types=1);

namespace App\Modules\Returns\Console;

use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Inventory\Models\StockLot;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Returns\Models\ReturnItem;
use App\Support\Audit\AuditLogger;
use App\Support\Math\DecimalMath;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Safe historical repair planner/applier for pre-v1.1.0 unlinked sales returns
 * whose StockLot entered at 0.0000 cost (e.g., SRT-000001).
 * Defaults STRICTLY to read-only dry-run!
 */
final class RepairLegacyReturnCogsCommand extends Command
{
    protected $signature = 'returns:repair-legacy-cogs
        {--factory=factory_1 : Factory key}
        {--return-number= : Target return number (e.g. SRT-000001)}
        {--unit-cost= : Verified documented unit cost to apply}
        {--reason= : Audit reason (min 10 chars, required for --apply)}
        {--backup-confirmed : Explicit confirmation that a verified backup exists before --apply}
        {--apply : Apply changes (omit for read-only dry-run)}';

    protected $description = 'Dry-run or apply audited unit-cost repair for legacy unlinked sales returns with zero cost.';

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

        $targetNum = $this->option('return-number');
        $query = ReturnDocument::query()
            ->with('items.item:id,name')
            ->where('type', 'sales_return')
            ->where('status', 'posted')
            ->whereNull('original_invoice_id');
        if (is_string($targetNum) && trim($targetNum) !== '') {
            $query->where('return_number', trim($targetNum));
        }

        $docs = $query->orderBy('id')->get();
        if ($docs->isEmpty()) {
            $this->info('No legacy unlinked posted sales returns found.');

            return self::SUCCESS;
        }

        $apply = (bool) $this->option('apply');
        $unitCostArg = $this->option('unit-cost');
        $reason = trim((string) ($this->option('reason') ?? ''));

        if ($apply) {
            if (! is_string($unitCostArg) || ! DecimalMath::isPositive(DecimalMath::cost($unitCostArg))) {
                $this->error('--apply requires a positive --unit-cost.');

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

        $this->line($apply ? '=== APPLY MODE ===' : '=== DRY-RUN MODE (READ-ONLY) ===');

        foreach ($docs as $doc) {
            foreach ($doc->items as $line) {
                /** @var ReturnItem $line */
                $lot = $line->stock_lot_id !== null
                    ? StockLot::query()->find($line->stock_lot_id)
                    : StockLot::query()->where('source_type', 'sales_return')->where('source_id', $line->id)->first();

                $oldCost = DecimalMath::cost((string) $line->unit_cost);
                $oldCogs = DecimalMath::money((string) $line->cogs_amount);
                $oldLotCost = $lot !== null ? DecimalMath::cost((string) $lot->unit_cost) : 'N/A';

                $suggestedCost = is_string($unitCostArg) && $unitCostArg !== ''
                    ? DecimalMath::cost($unitCostArg)
                    : $this->suggestProductionCost((int) $line->item_id);

                $newCogs = $suggestedCost !== null && $line->condition === 'good'
                    ? DecimalMath::mulMoney((string) $line->quantity, $suggestedCost)
                    : $oldCogs;

                $this->line("Return {$doc->return_number} | Line #{$line->id} ({$line->item->name}, qty={$line->quantity}, cond={$line->condition}):");
                $this->line("  BEFORE: unit_cost={$oldCost}, cogs_amount={$oldCogs}, lot_id=".($lot?->id ?? 'none')." lot_cost={$oldLotCost}");
                $this->line('  AFTER : unit_cost='.($suggestedCost ?? 'UNKNOWN').", cogs_amount={$newCogs}, delta_profit=+".DecimalMath::subMoney($newCogs, $oldCogs));

                if ($lot !== null && $suggestedCost !== null) {
                    $allLots = StockLot::query()->where('item_id', $line->item_id)->where('remaining_qty', '>', 0)->get();
                    $oldVal = '0.0000';
                    $newVal = '0.0000';
                    $totQty = '0.000';
                    foreach ($allLots as $l) {
                        $rq = DecimalMath::qty((string) $l->remaining_qty);
                        $totQty = DecimalMath::addQty($totQty, $rq);
                        $oldVal = DecimalMath::add($oldVal, DecimalMath::mul($rq, (string) $l->unit_cost, 4), 4);
                        $lc = $l->id === $lot->id ? $suggestedCost : (string) $l->unit_cost;
                        $newVal = DecimalMath::add($newVal, DecimalMath::mul($rq, $lc, 4), 4);
                    }
                    if (DecimalMath::isPositive($totQty)) {
                        $this->line('  ITEM WEIGHTED AVG: '.DecimalMath::costPerUnit($oldVal, $totQty).' -> '.DecimalMath::costPerUnit($newVal, $totQty));
                    }
                }

                if ($apply && $suggestedCost !== null) {
                    DB::transaction(function () use ($line, $lot, $suggestedCost, $newCogs, $oldCost, $oldCogs, $oldLotCost, $reason): void {
                        $line->update([
                            'unit_cost' => $suggestedCost,
                            'cogs_amount' => $newCogs,
                            'cost_source' => 'legacy_repaired',
                            'override_reason' => $reason,
                        ]);
                        if ($lot !== null) {
                            $lot->update(['unit_cost' => $suggestedCost]);
                        }
                        AuditLogger::log(
                            action: 'return.legacy_cogs_repaired',
                            entityType: 'return_item',
                            entityId: $line->id,
                            userId: null,
                            reason: $reason,
                            before: ['unit_cost' => $oldCost, 'cogs_amount' => $oldCogs, 'lot_cost' => $oldLotCost],
                            after: ['unit_cost' => $suggestedCost, 'cogs_amount' => $newCogs, 'lot_cost' => $suggestedCost],
                        );
                    });
                    $this->info("  APPLIED repair on line #{$line->id}.");
                }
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
