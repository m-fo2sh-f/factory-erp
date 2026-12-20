<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('returns', function (Blueprint $table): void {
            $table->id();
            $table->string('return_number', 50)->unique();
            $table->enum('type', ['sales_return', 'purchase_return']);
            $table->foreignId('party_id')->constrained('parties')->restrictOnDelete();
            $table->unsignedBigInteger('original_invoice_id')->nullable();
            $table->date('return_date');
            $table->decimal('total_amount', 12, 2);
            $table->decimal('refunded_amount', 12, 2)->default(0.00);
            $table->enum('status', ['posted', 'cancelled'])->default('posted');
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();

            $table->index(['type', 'return_date']);
            $table->index(['party_id', 'return_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('returns');
    }
};
