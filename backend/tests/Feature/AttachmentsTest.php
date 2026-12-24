<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class AttachmentsTest extends TestCase
{
    private string $token1 = '';

    private string $token2 = '';

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');
        Artisan::call('factories:migrate', ['--fresh' => true]);
        Artisan::call('factories:seed');

        $this->token1 = (string) $this->flushHeaders()
            ->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', ['username' => 'admin', 'password' => '123456'])
            ->assertOk()
            ->json('data.token');

        $this->token2 = (string) $this->flushHeaders()
            ->withHeader('X-Factory', 'factory_2')
            ->postJson('/api/v1/auth/login', ['username' => 'admin', 'password' => '123456'])
            ->assertOk()
            ->json('data.token');
    }

    public function test_isolated_image_upload_list_stream_and_delete(): void
    {
        $supplier = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'مورد اختبار',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
        ])->assertStatus(201)->json('data');

        $fabric = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'قماش اختبار',
            'type' => 'fabric',
            'unit' => 'kg',
        ])->assertStatus(201)->json('data');

        $invoice = $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier['id'],
            'invoice_date' => '2026-12-20',
            'items' => [['item_id' => $fabric['id'], 'gross_quantity' => '10.000', 'unit_price' => '100.00']],
        ])->assertStatus(201)->json('data');

        // Reject nonexistent attachable record
        $this->withFactory1()->post('/api/v1/attachments', [
            'attachable_type' => 'purchase_invoice',
            'attachable_id' => 999999,
            'file' => UploadedFile::fake()->image('orphan.jpg', 100, 100),
        ])->assertStatus(422);

        // Reject non-image file
        $this->withFactory1()->post('/api/v1/attachments', [
            'attachable_type' => 'purchase_invoice',
            'attachable_id' => $invoice['id'],
            'file' => UploadedFile::fake()->create('doc.txt', 10, 'text/plain'),
        ])->assertStatus(422);

        $image = UploadedFile::fake()->image('invoice.jpg', 800, 600);
        $uploaded = $this->withFactory1()->post('/api/v1/attachments', [
            'attachable_type' => 'purchase_invoice',
            'attachable_id' => $invoice['id'],
            'caption' => 'صورة فاتورة المورد',
            'file' => $image,
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->getJson("/api/v1/attachments?attachable_type=purchase_invoice&attachable_id={$invoice['id']}")
            ->assertOk()
            ->assertJsonCount(1, 'data');

        $this->withFactory1()->get("/api/v1/attachments/{$uploaded['id']}/file")
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff');

        // Cross-factory isolation
        $this->withFactory2()->get("/api/v1/attachments/{$uploaded['id']}/file")
            ->assertStatus(404);

        $this->withFactory1()->deleteJson("/api/v1/attachments/{$uploaded['id']}")
            ->assertOk();

        $this->withFactory1()->getJson("/api/v1/attachments?attachable_type=purchase_invoice&attachable_id={$invoice['id']}")
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    private function withFactory1(): self
    {
        return $this->flushHeaders()->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$this->token1}",
        ]);
    }

    private function withFactory2(): self
    {
        return $this->flushHeaders()->withHeaders([
            'X-Factory' => 'factory_2',
            'Authorization' => "Bearer {$this->token2}",
        ]);
    }
}
