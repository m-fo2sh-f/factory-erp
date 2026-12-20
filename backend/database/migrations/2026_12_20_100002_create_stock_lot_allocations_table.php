<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_lot_allocations', function (Blueprint $table): void {
            $table->id();
            $table->string('allocatable_type', 80);
            $table->unsignedBigInteger('allocatable_id');
            $table->foreignId('stock_lot_id')->constrained('stock_lots')->restrictOnDelete();
            $table->decimal('quantity', 12, 3);
            $table->decimal('unit_cost', 14, 4);
            $table->timestamp('created_at')->useCurrent();

            $table->index(['allocatable_type', 'allocatable_id'], 'stock_lot_alloc_morph_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_lot_allocations');
    }
};
