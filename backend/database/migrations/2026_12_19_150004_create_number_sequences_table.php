<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('number_sequences', function (Blueprint $table): void {
            $table->string('key', 60)->primary();
            $table->string('prefix', 20);
            $table->unsignedBigInteger('last_number')->default(0);
            $table->timestamp('updated_at')->nullable();
        });

        $now = now();
        $defaults = [
            ['key' => 'item_fabric', 'prefix' => 'FAB'],
            ['key' => 'item_supply', 'prefix' => 'SUP'],
            ['key' => 'item_finished', 'prefix' => 'FIN'],
            ['key' => 'purchase_invoice', 'prefix' => 'PINV'],
            ['key' => 'sales_invoice', 'prefix' => ''],
            ['key' => 'production_batch', 'prefix' => 'PRD'],
            ['key' => 'shop_floor_issue', 'prefix' => 'ISS'],
            ['key' => 'stock_adjustment', 'prefix' => 'ADJ'],
            ['key' => 'payment', 'prefix' => 'PAY'],
            ['key' => 'return_sales', 'prefix' => 'SRT'],
            ['key' => 'return_purchase', 'prefix' => 'PRT'],
            ['key' => 'expense', 'prefix' => 'EXP'],
        ];

        DB::table('number_sequences')->insertOrIgnore(array_map(
            static fn (array $row): array => [
                'key' => $row['key'],
                'prefix' => $row['prefix'],
                'last_number' => 0,
                'updated_at' => $now,
            ],
            $defaults,
        ));
    }

    public function down(): void
    {
        Schema::dropIfExists('number_sequences');
    }
};
