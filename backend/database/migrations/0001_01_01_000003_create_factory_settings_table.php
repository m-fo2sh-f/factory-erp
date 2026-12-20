<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('factory_settings', function (Blueprint $table): void {
            $table->id();
            $table->string('factory_name', 150);
            $table->string('subtitle', 150)->nullable();
            $table->text('phones')->nullable();
            $table->string('address', 255)->nullable();
            $table->text('invoice_footer_notes')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('factory_settings');
    }
};
