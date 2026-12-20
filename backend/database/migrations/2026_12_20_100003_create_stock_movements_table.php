<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_movements', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('item_id')->constrained('items')->restrictOnDelete();
            $table->foreignId('stock_lot_id')->nullable()->constrained('stock_lots')->restrictOnDelete();
            $table->enum('stock_bucket', ['normal', 'damaged'])->default('normal');
            $table->enum('direction', ['in', 'out']);
            $table->decimal('quantity', 12, 3);
            $table->decimal('unit_cost', 14, 4);
            $table->decimal('stock_after', 12, 3);
            $table->string('reference_type', 80);
            $table->unsignedBigInteger('reference_id');
            $table->string('notes', 255)->nullable();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['item_id', 'created_at']);
            $table->index(['reference_type', 'reference_id'], 'stock_movements_ref_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_movements');
    }
};
