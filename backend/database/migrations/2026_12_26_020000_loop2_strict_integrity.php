<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Atomic, scoped idempotency keys (factory + user + key + method + path + in_progress status)
        Schema::table('idempotency_keys', function (Blueprint $table): void {
            $table->dropUnique('idempotency_unique_idx');
            $table->string('factory_key', 32)->default('factory_1')->after('id');
            $table->unsignedBigInteger('user_id')->nullable()->after('factory_key');
            $table->string('status', 20)->default('completed')->after('request_hash');
            $table->timestamp('locked_at')->nullable()->after('status');
            $table->unique(
                ['factory_key', 'user_id', 'idempotency_key', 'method', 'path'],
                'idempotency_scoped_unique_idx',
            );
            $table->index(['expires_at'], 'idempotency_expires_idx');
        });

        // 2. Exact damaged-lot allocations so every damaged step & cancellation preserves lot cost identity
        Schema::create('damaged_stock_allocations', function (Blueprint $table): void {
            $table->id();
            $table->string('allocatable_type', 60);
            $table->unsignedBigInteger('allocatable_id');
            $table->foreignId('damaged_stock_lot_id')
                ->constrained('damaged_stock_lots')
                ->restrictOnDelete();
            $table->decimal('quantity', 12, 3);
            $table->decimal('unit_cost', 14, 4);
            $table->timestamp('created_at')->useCurrent();

            $table->index(['allocatable_type', 'allocatable_id'], 'damaged_alloc_ref_idx');
            $table->index(['damaged_stock_lot_id'], 'damaged_alloc_lot_idx');
        });

        // 3. Exact sales return cost allocations (lot-by-lot reversal across multi-price sales lines)
        Schema::create('return_cost_allocations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('return_item_id')
                ->constrained('return_items')
                ->restrictOnDelete();
            $table->foreignId('sales_invoice_item_id')
                ->constrained('sales_invoice_items')
                ->restrictOnDelete();
            $table->foreignId('stock_lot_id')
                ->constrained('stock_lots')
                ->restrictOnDelete();
            $table->decimal('quantity', 12, 3);
            $table->decimal('unit_cost', 14, 4);
            $table->timestamp('created_at')->useCurrent();

            $table->index(['sales_invoice_item_id', 'stock_lot_id'], 'ret_cost_alloc_sales_lot_idx');
            $table->index(['return_item_id'], 'ret_cost_alloc_item_idx');
        });

        // 4. Document provenance for legacy purchase returns (no global FIFO leakage across suppliers)
        Schema::table('return_items', function (Blueprint $table): void {
            $table->foreignId('original_lot_id')
                ->nullable()
                ->after('purchase_invoice_item_id')
                ->constrained('stock_lots')
                ->restrictOnDelete();
        });

        // 5. Track cancellation date so period analytics never rewrite past open-period months retroactively
        foreach ([
            'sales_invoices',
            'purchase_invoices',
            'returns',
            'production_batches',
            'shop_floor_issues',
            'stock_adjustments',
            'expenses',
        ] as $tbl) {
            if (! Schema::hasColumn($tbl, 'cancelled_at')) {
                Schema::table($tbl, function (Blueprint $table) use ($tbl): void {
                    $table->date('cancelled_at')->nullable()->after('status');
                    $table->index(['status', 'cancelled_at'], "{$tbl}_status_cancel_idx");
                });
            }
        }

        // 6. Database-level CHECK constraints on MariaDB/MySQL (fail-closed: check information_schema, never swallow errors!)
        if (in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true)) {
            $checks = [
                ['items', 'chk_items_current_stock_nonneg', 'current_stock >= 0'],
                ['items', 'chk_items_damaged_stock_nonneg', 'damaged_stock >= 0'],
                ['stock_lots', 'chk_stock_lots_bounds', 'remaining_qty >= 0 AND remaining_qty <= initial_qty'],
                ['damaged_stock_lots', 'chk_damaged_lots_bounds', 'remaining_qty >= 0 AND remaining_qty <= initial_qty'],
            ];
            foreach ($checks as [$table, $name, $expr]) {
                $exists = DB::selectOne(
                    'SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?',
                    [$table, $name],
                );
                if ((int) ($exists->cnt ?? 0) === 0) {
                    DB::statement("ALTER TABLE `{$table}` ADD CONSTRAINT `{$name}` CHECK ({$expr})");
                }
            }
        }
    }

    public function down(): void
    {
        if (in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true)) {
            foreach ([
                ['items', 'chk_items_current_stock_nonneg'],
                ['items', 'chk_items_damaged_stock_nonneg'],
                ['stock_lots', 'chk_stock_lots_bounds'],
                ['damaged_stock_lots', 'chk_damaged_lots_bounds'],
            ] as [$tbl, $name]) {
                $exists = DB::selectOne(
                    'SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?',
                    [$tbl, $name],
                );
                if ((int) ($exists->cnt ?? 0) > 0) {
                    DB::statement("ALTER TABLE `{$tbl}` DROP CONSTRAINT `{$name}`");
                }
            }
        }

        foreach ([
            'sales_invoices',
            'purchase_invoices',
            'returns',
            'production_batches',
            'shop_floor_issues',
            'stock_adjustments',
            'expenses',
        ] as $tbl) {
            if (Schema::hasColumn($tbl, 'cancelled_at')) {
                Schema::table($tbl, function (Blueprint $table) use ($tbl): void {
                    $table->dropIndex("{$tbl}_status_cancel_idx");
                    $table->dropColumn('cancelled_at');
                });
            }
        }

        Schema::table('return_items', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('original_lot_id');
        });

        Schema::dropIfExists('return_cost_allocations');
        Schema::dropIfExists('damaged_stock_allocations');

        Schema::table('idempotency_keys', function (Blueprint $table): void {
            $table->dropUnique('idempotency_scoped_unique_idx');
            $table->dropIndex('idempotency_expires_idx');
            $table->dropColumn(['factory_key', 'user_id', 'status', 'locked_at']);
            $table->unique(['idempotency_key', 'method', 'path'], 'idempotency_unique_idx');
        });
    }
};
