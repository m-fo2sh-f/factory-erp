<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_lots', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('item_id')->constrained('items')->restrictOnDelete();
            $table->foreignId('party_id')->nullable()->constrained('parties')->restrictOnDelete();
            $table->enum('source_type', ['purchase', 'opening', 'production', 'sales_return', 'adjustment']);
            $table->unsignedBigInteger('source_id')->nullable();
            $table->unsignedInteger('rolls_count')->nullable();
            $table->decimal('unit_cost', 14, 4);
            $table->decimal('initial_qty', 12, 3);
            $table->decimal('remaining_qty', 12, 3);
            $table->date('received_date');
            $table->string('notes', 255)->nullable();
            $table->timestamps();

            $table->index(['item_id', 'remaining_qty', 'received_date', 'id'], 'stock_lots_fifo_idx');
            $table->index(['source_type', 'source_id'], 'stock_lots_source_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_lots');
    }
};
