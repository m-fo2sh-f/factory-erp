<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shop_floor_issues', function (Blueprint $table): void {
            $table->id();
            $table->string('issue_number', 50)->unique();
            $table->date('issue_date');
            $table->enum('status', ['posted', 'cancelled'])->default('posted');
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();

            $table->index(['issue_date', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('shop_floor_issues');
    }
};
