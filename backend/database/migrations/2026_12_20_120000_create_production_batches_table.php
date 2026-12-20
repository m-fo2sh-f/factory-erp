<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('production_batches', function (Blueprint $table): void {
            $table->id();
            $table->string('batch_code', 50)->unique();
            $table->foreignId('finished_item_id')->constrained('items')->restrictOnDelete();
            $table->decimal('produced_quantity', 12, 3);
            $table->decimal('waste_kg', 12, 3)->default(0.000);
            $table->decimal('total_material_cost', 12, 2)->default(0.00);
            $table->decimal('unit_cost', 14, 4)->default(0.0000);
            $table->date('batch_date');
            $table->enum('status', ['posted', 'cancelled'])->default('posted');
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();

            $table->index(['batch_date', 'status']);
            $table->index(['finished_item_id', 'batch_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('production_batches');
    }
};
