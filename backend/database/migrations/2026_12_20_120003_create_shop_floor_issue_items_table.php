<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shop_floor_issue_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('shop_floor_issue_id')->constrained('shop_floor_issues')->restrictOnDelete();
            $table->foreignId('item_id')->constrained('items')->restrictOnDelete();
            $table->decimal('quantity', 12, 3);
            $table->decimal('total_cost', 12, 2)->default(0.00);
            $table->foreignId('preferred_lot_id')->nullable()->constrained('stock_lots')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('shop_floor_issue_items');
    }
};
