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
        // Reject non-image file
        $this->withFactory1()->post('/api/v1/attachments', [
            'attachable_type' => 'purchase_invoice',
            'attachable_id' => 1,
            'file' => UploadedFile::fake()->create('doc.txt', 10, 'text/plain'),
        ])->assertStatus(422);

        $image = UploadedFile::fake()->image('invoice.jpg', 800, 600);
        $uploaded = $this->withFactory1()->post('/api/v1/attachments', [
            'attachable_type' => 'purchase_invoice',
            'attachable_id' => 1,
            'caption' => 'صورة فاتورة المورد',
            'file' => $image,
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->getJson('/api/v1/attachments?attachable_type=purchase_invoice&attachable_id=1')
            ->assertOk()
            ->assertJsonCount(1, 'data');

        $this->withFactory1()->get("/api/v1/attachments/{$uploaded['id']}/file")
            ->assertOk();

        // Cross-factory isolation
        $this->withFactory2()->get("/api/v1/attachments/{$uploaded['id']}/file")
            ->assertStatus(404);

        $this->withFactory1()->deleteJson("/api/v1/attachments/{$uploaded['id']}")
            ->assertOk();

        $this->withFactory1()->getJson('/api/v1/attachments?attachable_type=purchase_invoice&attachable_id=1')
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
