<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('party_ledger', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('party_id')->constrained('parties');
            $table->date('transaction_date');
            $table->enum('entry_type', [
                'opening_balance',
                'invoice',
                'payment',
                'return',
                'discount',
                'reversal',
            ]);
            $table->string('reference_type', 80)->nullable();
            $table->unsignedBigInteger('reference_id')->nullable();
            $table->decimal('addition', 12, 2)->default(0);
            $table->decimal('deduction', 12, 2)->default(0);
            $table->decimal('balance_after', 12, 2);
            $table->string('description', 255);
            $table->foreignId('created_by')->nullable()->constrained('users');
            $table->timestamp('created_at')->nullable();

            $table->index(['party_id', 'transaction_date', 'id'], 'party_ledger_party_date_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('party_ledger');
    }
};
