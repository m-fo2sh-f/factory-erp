<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('return_items', function (Blueprint $table): void {
            $table->decimal('unit_cost', 14, 4)->default(0.0000)->after('subtotal');
            $table->decimal('cogs_amount', 12, 2)->default(0.00)->after('unit_cost');
        });

        Schema::table('sales_invoice_items', function (Blueprint $table): void {
            $table->string('price_mode', 10)->nullable()->after('quantity');
            $table->decimal('quoted_price', 12, 2)->nullable()->after('price_mode');
        });
    }

    public function down(): void
    {
        Schema::table('sales_invoice_items', function (Blueprint $table): void {
            $table->dropColumn(['price_mode', 'quoted_price']);
        });

        Schema::table('return_items', function (Blueprint $table): void {
            $table->dropColumn(['unit_cost', 'cogs_amount']);
        });
    }
};
