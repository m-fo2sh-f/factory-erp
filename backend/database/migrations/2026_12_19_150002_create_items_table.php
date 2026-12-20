<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('items', function (Blueprint $table): void {
            $table->id();
            $table->string('code', 50)->unique();
            $table->string('name', 150);
            $table->enum('type', ['fabric', 'supply', 'finished']);
            $table->enum('unit', ['kg', 'piece', 'dozen', 'pack', 'cone']);
            $table->unsignedInteger('pieces_per_unit')->default(1);
            $table->text('description')->nullable();
            $table->string('image_path', 255)->nullable();
            $table->decimal('current_stock', 12, 3)->default(0);
            $table->decimal('damaged_stock', 12, 3)->default(0);
            $table->decimal('min_stock', 12, 3)->default(0);
            $table->decimal('default_cost_price', 12, 2)->default(0);
            $table->decimal('default_sale_price', 12, 2)->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->index(['type', 'is_active']);
            $table->index('name');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('items');
    }
};
