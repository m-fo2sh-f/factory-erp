<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->string('role', 30)->default('owner')->after('password');
        });

        Schema::table('factory_settings', function (Blueprint $table): void {
            $table->date('period_closed_through')->nullable()->after('invoice_footer_notes');
        });

        Schema::table('returns', function (Blueprint $table): void {
            $table->boolean('is_legacy')->default(false)->after('status');
            $table->string('legacy_reason', 255)->nullable()->after('is_legacy');
        });

        Schema::table('return_items', function (Blueprint $table): void {
            $table->foreignId('sales_invoice_item_id')
                ->nullable()
                ->after('item_id')
                ->constrained('sales_invoice_items')
                ->restrictOnDelete();
            $table->foreignId('purchase_invoice_item_id')
                ->nullable()
                ->after('sales_invoice_item_id')
                ->constrained('purchase_invoice_items')
                ->restrictOnDelete();
            $table->string('cost_source', 30)->nullable()->after('cogs_amount');
            $table->string('override_reason', 255)->nullable()->after('cost_source');
        });

        Schema::create('damaged_stock_lots', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('item_id')->constrained('items')->restrictOnDelete();
            $table->string('source_type', 40);
            $table->unsignedBigInteger('source_id');
            $table->foreignId('return_item_id')
                ->nullable()
                ->constrained('return_items')
                ->restrictOnDelete();
            $table->decimal('unit_cost', 14, 4)->default(0.0000);
            $table->decimal('initial_qty', 12, 3);
            $table->decimal('remaining_qty', 12, 3);
            $table->date('received_date');
            $table->string('notes', 255)->nullable();
            $table->timestamps();

            $table->index(['item_id', 'remaining_qty', 'received_date'], 'damaged_lots_fifo_idx');
            $table->index(['source_type', 'source_id'], 'damaged_lots_source_idx');
        });

        Schema::create('audit_logs', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('user_id')->nullable();
            $table->string('action', 80);
            $table->string('entity_type', 60);
            $table->unsignedBigInteger('entity_id')->nullable();
            $table->string('reason', 255)->nullable();
            $table->json('before_state')->nullable();
            $table->json('after_state')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['entity_type', 'entity_id'], 'audit_logs_entity_idx');
            $table->index(['created_at'], 'audit_logs_created_idx');
        });

        Schema::create('idempotency_keys', function (Blueprint $table): void {
            $table->id();
            $table->string('idempotency_key', 128);
            $table->string('method', 10);
            $table->string('path', 190);
            $table->char('request_hash', 64);
            $table->unsignedSmallInteger('response_status');
            $table->longText('response_body');
            $table->timestamp('created_at')->useCurrent();
            $table->timestamp('expires_at')->nullable();

            $table->unique(['idempotency_key', 'method', 'path'], 'idempotency_unique_idx');
        });

        Schema::table('attachments', function (Blueprint $table): void {
            $table->timestamp('deleted_at')->nullable()->after('created_at');
        });
    }

    public function down(): void
    {
        Schema::table('attachments', function (Blueprint $table): void {
            $table->dropColumn('deleted_at');
        });

        Schema::dropIfExists('idempotency_keys');
        Schema::dropIfExists('audit_logs');
        Schema::dropIfExists('damaged_stock_lots');

        Schema::table('return_items', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('purchase_invoice_item_id');
            $table->dropConstrainedForeignId('sales_invoice_item_id');
            $table->dropColumn(['cost_source', 'override_reason']);
        });

        Schema::table('returns', function (Blueprint $table): void {
            $table->dropColumn(['is_legacy', 'legacy_reason']);
        });

        Schema::table('factory_settings', function (Blueprint $table): void {
            $table->dropColumn('period_closed_through');
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('role');
        });
    }
};
