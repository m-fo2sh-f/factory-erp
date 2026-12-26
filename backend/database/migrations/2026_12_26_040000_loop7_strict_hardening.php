<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Default new users strictly to least privilege ('operator'), NEVER 'owner'!
        if (Schema::hasColumn('users', 'role')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->string('role', 30)->default('operator')->change();
            });
        }

        // 2. Backfill cancelled_at for any legacy cancelled documents so period-preserving reports never drop them.
        $cancelDateMap = [
            'sales_invoices' => 'invoice_date',
            'purchase_invoices' => 'invoice_date',
            'returns' => 'return_date',
            'production_batches' => 'batch_date',
            'shop_floor_issues' => 'issue_date',
            'stock_adjustments' => 'adjustment_date',
            'expenses' => 'expense_date',
            'payments' => 'payment_date',
        ];
        foreach ($cancelDateMap as $table => $fallbackDateCol) {
            if (Schema::hasTable($table) && Schema::hasColumn($table, 'cancelled_at') && Schema::hasColumn($table, $fallbackDateCol)) {
                DB::table($table)
                    ->where('status', 'cancelled')
                    ->whereNull('cancelled_at')
                    ->update(['cancelled_at' => DB::raw($fallbackDateCol)]);
            }
        }

        // 3. Fail-closed MariaDB/MySQL engine-version + data preflight before enforcing CHECK constraints!
        $driver = DB::connection()->getDriverName();
        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            $versionRow = DB::selectOne('SELECT VERSION() AS ver');
            $version = (string) ($versionRow->ver ?? '');
            $isMariaDb = stripos($version, 'mariadb') !== false;
            if (preg_match('/(\d+\.\d+\.\d+)/', $version, $m) === 1) {
                $semver = $m[1];
                if ($isMariaDb && version_compare($semver, '10.2.1', '<')) {
                    throw new RuntimeException("MariaDB {$semver} does not enforce CHECK constraints (minimum 10.2.1 required).");
                }
                if (! $isMariaDb && version_compare($semver, '8.0.16', '<')) {
                    throw new RuntimeException("MySQL {$semver} does not enforce CHECK constraints (minimum 8.0.16 required).");
                }
            }

            $preflight = [
                ['users', 'chk_users_role_valid', "role NOT IN ('owner', 'operator') OR role IS NULL", "role IN ('owner', 'operator')"],
                ['parties', 'chk_parties_type_valid', "type NOT IN ('supplier', 'trader') OR type IS NULL", "type IN ('supplier', 'trader')"],
                ['items', 'chk_items_current_stock_nonneg', 'current_stock < 0', 'current_stock >= 0'],
                ['items', 'chk_items_damaged_stock_nonneg', 'damaged_stock < 0', 'damaged_stock >= 0'],
                ['stock_lots', 'chk_stock_lots_bounds', 'remaining_qty < 0 OR remaining_qty > initial_qty', 'remaining_qty >= 0 AND remaining_qty <= initial_qty'],
                ['damaged_stock_lots', 'chk_damaged_lots_bounds', 'remaining_qty < 0 OR remaining_qty > initial_qty', 'remaining_qty >= 0 AND remaining_qty <= initial_qty'],
            ];

            foreach ($preflight as [$table, $name, $badWhere, $expr]) {
                $badCount = (int) (DB::selectOne("SELECT COUNT(*) AS cnt FROM `{$table}` WHERE {$badWhere}")->cnt ?? 0);
                if ($badCount > 0) {
                    throw new RuntimeException("Preflight failed: table `{$table}` has {$badCount} row(s) violating CHECK `{$name}` ({$expr}).");
                }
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

        if (Schema::hasColumn('users', 'role')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->string('role', 30)->default('owner')->change();
            });
        }
    }
};
