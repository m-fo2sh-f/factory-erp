<?php

declare(strict_types=1);

namespace App\Modules\Factory\Console;

use App\Modules\Catalog\Models\Item;
use App\Modules\Factory\Console\Concerns\ResolvesFactoryTargets;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Modules\Inventory\Models\DamagedStockLot;
use App\Modules\Inventory\Models\StockLot;
use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Models\PartyLedgerEntry;
use App\Support\Math\DecimalMath;
use Illuminate\Console\Command;

final class ReconcileFactoriesCommand extends Command
{
    use ResolvesFactoryTargets;

    protected $signature = 'factories:reconcile {--factory= : Optional single factory key (factory_1 or factory_2)}';

    protected $description = 'Verify items.current_stock vs stock_lots, damaged_stock vs damaged_stock_lots, and parties.current_balance vs party_ledger_entries.';

    public function handle(
        FactoryRegistryInterface $registry,
        FactoryConnectionSwitcherInterface $switcher,
    ): int {
        $targets = $this->resolveFactoryTargets($registry);
        if ($targets === null) {
            return self::FAILURE;
        }
        $mismatches = 0;

        foreach ($targets as $factoryKey) {
            $switcher->useFactory($factoryKey);
            $this->line("=== Reconciling {$factoryKey} ===");

            $lotSums = StockLot::query()
                ->groupBy('item_id')
                ->selectRaw('item_id, COALESCE(SUM(remaining_qty), 0) AS sum_qty')
                ->pluck('sum_qty', 'item_id');

            $damagedSums = DamagedStockLot::query()
                ->groupBy('item_id')
                ->selectRaw('item_id, COALESCE(SUM(remaining_qty), 0) AS sum_qty')
                ->pluck('sum_qty', 'item_id');

            $items = Item::query()->orderBy('id')->get(['id', 'code', 'name', 'current_stock', 'damaged_stock']);
            foreach ($items as $item) {
                $stock = DecimalMath::qty((string) $item->current_stock);
                $lotSum = DecimalMath::qty((string) ($lotSums[$item->id] ?? '0'));
                if (! DecimalMath::eq($stock, $lotSum)) {
                    $mismatches++;
                    $this->error("  [STOCK MISMATCH] Item #{$item->id} ({$item->name}): current_stock={$stock} vs lots={$lotSum}");
                }

                $damaged = DecimalMath::qty((string) $item->damaged_stock);
                $damagedLotSum = DecimalMath::qty((string) ($damagedSums[$item->id] ?? '0'));
                if (DecimalMath::isPositive($damaged) && ! DecimalMath::eq($damaged, $damagedLotSum)) {
                    // Unlotted legacy damaged rows created before damaged_stock_lots are warned, while excess lots fail.
                    if (DecimalMath::gt($damagedLotSum, $damaged)) {
                        $mismatches++;
                        $this->error("  [DAMAGED MISMATCH] Item #{$item->id} ({$item->name}): damaged_stock={$damaged} vs damaged_lots={$damagedLotSum}");
                    } else {
                        $this->warn("  [DAMAGED LEGACY] Item #{$item->id} ({$item->name}): damaged_stock={$damaged}, tracked_lots={$damagedLotSum}");
                    }
                }
            }

            $ledgerSums = PartyLedgerEntry::query()
                ->groupBy('party_id')
                ->selectRaw('party_id, COALESCE(SUM(addition - deduction), 0) AS sum_bal')
                ->pluck('sum_bal', 'party_id');

            $parties = Party::query()->orderBy('id')->get(['id', 'name', 'type', 'current_balance']);
            foreach ($parties as $party) {
                $bal = DecimalMath::money((string) $party->current_balance);
                $ledgerSum = DecimalMath::money((string) ($ledgerSums[$party->id] ?? '0'));
                if (! DecimalMath::eq($bal, $ledgerSum)) {
                    $mismatches++;
                    $this->error("  [LEDGER MISMATCH] Party #{$party->id} ({$party->name}): current_balance={$bal} vs ledger={$ledgerSum}");
                }
            }

            $this->info("  Checked {$items->count()} items, {$parties->count()} parties.");
        }

        if ($mismatches > 0) {
            $this->error("Reconciliation FAILED with {$mismatches} mismatch(es).");

            return self::FAILURE;
        }

        $this->info('Reconciliation PASSED: 0 mismatches.');

        return self::SUCCESS;
    }
}
