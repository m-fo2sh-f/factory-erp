<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payments', function (Blueprint $table): void {
            $table->id();
            $table->string('payment_number', 50)->unique();
            $table->foreignId('party_id')->constrained('parties')->restrictOnDelete();
            $table->enum('direction', ['in', 'out']);
            $table->enum('kind', ['payment', 'discount'])->default('payment');
            $table->enum('method', ['cash', 'bank', 'instapay', 'cheque', 'discount']);
            $table->decimal('amount', 12, 2);
            $table->string('cheque_number', 80)->nullable();
            $table->date('due_date')->nullable();
            $table->enum('status', ['cleared', 'pending', 'bounced', 'cancelled'])->default('cleared');
            $table->date('payment_date');
            $table->timestamp('cleared_at')->nullable();
            $table->string('reference_type', 80)->nullable();
            $table->unsignedBigInteger('reference_id')->nullable();
            $table->string('notes', 255)->nullable();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();

            $table->index(['status', 'due_date']);
            $table->index(['party_id', 'payment_date']);
            $table->index(['reference_type', 'reference_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
    }
};
