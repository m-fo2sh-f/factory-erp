<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Add lease_token to idempotency_keys so reclaimed/stale workers cannot clobber newer locks
        if (! Schema::hasColumn('idempotency_keys', 'lease_token')) {
            Schema::table('idempotency_keys', function (Blueprint $table): void {
                $table->string('lease_token', 64)->nullable()->after('locked_at');
            });
        }

        // 2. Add cancelled_at to payments so cancelled discounts/payments preserve period reporting
        if (! Schema::hasColumn('payments', 'cancelled_at')) {
            Schema::table('payments', function (Blueprint $table): void {
                $table->date('cancelled_at')->nullable()->after('status');
                $table->index(['status', 'cancelled_at'], 'payments_status_cancel_idx');
            });
        }

        // 3. Fail-closed DB CHECK constraints on MariaDB/MySQL (checks information_schema first, never swallows real errors!)
        if (in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true)) {
            $checks = [
                ['users', 'chk_users_role_valid', "role IN ('owner', 'operator')"],
                ['parties', 'chk_parties_type_valid', "type IN ('supplier', 'trader')"],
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
                ['users', 'chk_users_role_valid'],
                ['parties', 'chk_parties_type_valid'],
                ['items', 'chk_items_current_stock_nonneg'],
                ['items', 'chk_items_damaged_stock_nonneg'],
                ['stock_lots', 'chk_stock_lots_bounds'],
                ['damaged_stock_lots', 'chk_damaged_lots_bounds'],
            ] as [$table, $name]) {
                $exists = DB::selectOne(
                    'SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?',
                    [$table, $name],
                );
                if ((int) ($exists->cnt ?? 0) > 0) {
                    DB::statement("ALTER TABLE `{$table}` DROP CONSTRAINT `{$name}`");
                }
            }
        }

        if (Schema::hasColumn('payments', 'cancelled_at')) {
            Schema::table('payments', function (Blueprint $table): void {
                $table->dropIndex('payments_status_cancel_idx');
                $table->dropColumn('cancelled_at');
            });
        }

        if (Schema::hasColumn('idempotency_keys', 'lease_token')) {
            Schema::table('idempotency_keys', function (Blueprint $table): void {
                $table->dropColumn('lease_token');
            });
        }
    }
};
