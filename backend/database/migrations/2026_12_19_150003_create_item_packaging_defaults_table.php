<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('item_packaging_defaults', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('finished_item_id')->constrained('items')->restrictOnDelete();
            $table->foreignId('supply_item_id')->constrained('items');
            $table->decimal('qty_per_piece', 12, 3)->default(1);
            $table->timestamps();

            $table->unique(['finished_item_id', 'supply_item_id'], 'item_packaging_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('item_packaging_defaults');
    }
};
