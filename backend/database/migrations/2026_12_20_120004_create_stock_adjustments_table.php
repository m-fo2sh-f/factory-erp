<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_adjustments', function (Blueprint $table): void {
            $table->id();
            $table->string('adjustment_number', 50)->unique();
            $table->foreignId('item_id')->constrained('items')->restrictOnDelete();
            $table->enum('stock_bucket', ['normal', 'damaged'])->default('normal');
            $table->enum('adjustment_type', ['count_correction', 'opening_stock', 'repair_to_normal', 'damaged_writeoff']);
            $table->decimal('system_qty_before', 12, 3);
            $table->decimal('actual_qty_after', 12, 3);
            $table->decimal('diff_qty', 12, 3);
            $table->decimal('unit_cost', 14, 4)->default(0.0000);
            $table->decimal('total_cost', 12, 2)->default(0.00);
            $table->foreignId('party_id')->nullable()->constrained('parties')->restrictOnDelete();
            $table->date('adjustment_date');
            $table->enum('status', ['posted', 'cancelled'])->default('posted');
            $table->string('notes', 255)->nullable();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();

            $table->index(['item_id', 'adjustment_date']);
            $table->index(['adjustment_type', 'adjustment_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_adjustments');
    }
};
