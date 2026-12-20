<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('production_materials', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('production_batch_id')->constrained('production_batches')->restrictOnDelete();
            $table->foreignId('item_id')->constrained('items')->restrictOnDelete();
            $table->decimal('quantity_used', 12, 3);
            $table->decimal('total_cost', 12, 2)->default(0.00);
            $table->foreignId('preferred_lot_id')->nullable()->constrained('stock_lots')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('production_materials');
    }
};
