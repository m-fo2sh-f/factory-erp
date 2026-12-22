<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('parties', function (Blueprint $table): void {
            $table->index(['type', 'current_balance'], 'parties_type_balance_idx');
        });

        Schema::table('items', function (Blueprint $table): void {
            $table->index(['is_active', 'min_stock', 'current_stock'], 'items_low_stock_idx');
        });

        Schema::table('payments', function (Blueprint $table): void {
            $table->index(['status', 'method', 'due_date'], 'payments_pending_cheques_idx');
        });

        Schema::table('returns', function (Blueprint $table): void {
            $table->index(['status', 'type', 'return_date'], 'returns_status_type_date_idx');
        });

        Schema::table('sales_invoices', function (Blueprint $table): void {
            $table->index(['status', 'invoice_date'], 'sales_status_date_idx');
        });

        Schema::table('purchase_invoices', function (Blueprint $table): void {
            $table->index(['status', 'invoice_date'], 'purchases_status_date_idx');
        });

        Schema::table('expenses', function (Blueprint $table): void {
            $table->index(['status', 'expense_date'], 'expenses_status_date_idx');
        });
    }

    public function down(): void
    {
        Schema::table('parties', function (Blueprint $table): void {
            $table->dropIndex('parties_type_balance_idx');
        });

        Schema::table('items', function (Blueprint $table): void {
            $table->dropIndex('items_low_stock_idx');
        });

        Schema::table('payments', function (Blueprint $table): void {
            $table->dropIndex('payments_pending_cheques_idx');
        });

        Schema::table('returns', function (Blueprint $table): void {
            $table->dropIndex('returns_status_type_date_idx');
        });

        Schema::table('sales_invoices', function (Blueprint $table): void {
            $table->dropIndex('sales_status_date_idx');
        });

        Schema::table('purchase_invoices', function (Blueprint $table): void {
            $table->dropIndex('purchases_status_date_idx');
        });

        Schema::table('expenses', function (Blueprint $table): void {
            $table->dropIndex('expenses_status_date_idx');
        });
    }
};
