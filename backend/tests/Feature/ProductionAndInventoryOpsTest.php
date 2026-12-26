<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Catalog\Models\Item;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Inventory\Services\DamagedLotLedgerService;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

final class ProductionAndInventoryOpsTest extends TestCase
{
    private string $token1 = '';

    private string $token2 = '';

    protected function setUp(): void
    {
        parent::setUp();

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

    public function test_production_batch_costing_cancel_guard_and_movements(): void
    {
        $fabric = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'فاسيه مكس',
            'type' => 'fabric',
            'unit' => 'kg',
            'default_cost_price' => '100.00',
        ])->assertStatus(201)->json('data');

        $bag = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'كيس وسط',
            'type' => 'supply',
            'unit' => 'piece',
            'default_cost_price' => '0.50',
        ])->assertStatus(201)->json('data');

        $finished = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بيجامة زرار',
            'type' => 'finished',
            'unit' => 'dozen',
            'default_sale_price' => '1710.00',
        ])->assertStatus(201)->json('data');

        // Seed opening stock: 100 kg fabric @ 100.00 + 200 bags @ 0.50
        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $fabric['id'],
            'adjustment_type' => 'opening_stock',
            'quantity' => '100.000',
            'unit_cost' => '100.00',
            'adjustment_date' => '2026-12-01',
        ])->assertStatus(201);

        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $bag['id'],
            'adjustment_type' => 'opening_stock',
            'quantity' => '200.000',
            'unit_cost' => '0.50',
            'adjustment_date' => '2026-12-01',
        ])->assertStatus(201);

        // Reject JSON float
        $this->withFactory1()->postJson('/api/v1/production-batches', [
            'finished_item_id' => $finished['id'],
            'produced_quantity' => 7.5,
            'batch_date' => '2026-12-20',
            'materials' => [['item_id' => $fabric['id'], 'quantity_used' => '20.000']],
        ])->assertStatus(422);

        // Produce 7.5 dozen (90 pieces) consuming 30 kg fabric (3000) + 90 bags (45) = 3045.00
        // unit_cost = 3045.00 / 7.500 = 406.0000 per dozen
        $batch = $this->withFactory1()->postJson('/api/v1/production-batches', [
            'finished_item_id' => $finished['id'],
            'produced_quantity' => '7.500',
            'waste_kg' => '2.100',
            'batch_date' => '2026-12-20',
            'materials' => [
                ['item_id' => $fabric['id'], 'quantity_used' => '30.000'],
                ['item_id' => $bag['id'], 'quantity_used' => '90.000'],
            ],
        ])->assertStatus(201)
            ->assertJsonPath('data.batch_code', 'PRD-000001')
            ->assertJsonPath('data.total_material_cost', '3045.00')
            ->assertJsonPath('data.unit_cost', '406.0000')
            ->json('data');

        $this->withFactory1()->getJson("/api/v1/items/{$fabric['id']}")
            ->assertOk()->assertJsonPath('data.current_stock', '70.000');
        $this->withFactory1()->getJson("/api/v1/items/{$bag['id']}")
            ->assertOk()->assertJsonPath('data.current_stock', '110.000');
        $this->withFactory1()->getJson("/api/v1/items/{$finished['id']}")
            ->assertOk()->assertJsonPath('data.current_stock', '7.500');

        // Cross-factory isolation
        $this->withFactory2()->postJson("/api/v1/production-batches/{$batch['id']}/cancel")
            ->assertStatus(404);

        // Partially consume finished lot -> block cancellation
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $issuer = $this->app->make(StockLotIssuerInterface::class);
        $issuer->issueFromLots((int) $finished['id'], '1.000', 'temp_sale', 1, 'temp_sale', 1, 1);

        $this->withFactory1()->postJson("/api/v1/production-batches/{$batch['id']}/cancel")
            ->assertStatus(422);

        $issuer->restoreAllocatedLots((int) $finished['id'], 'temp_sale', 1, 'temp_sale_cancel', 1, 1);

        // Cancel batch restores everything cleanly
        $this->withFactory1()->postJson("/api/v1/production-batches/{$batch['id']}/cancel")
            ->assertOk()->assertJsonPath('data.status', 'cancelled');

        $this->assertSame('100.000', (string) Item::query()->findOrFail($fabric['id'])->current_stock);
        $this->assertSame('200.000', (string) Item::query()->findOrFail($bag['id'])->current_stock);
        $this->assertSame('0.000', (string) Item::query()->findOrFail($finished['id'])->current_stock);

        // Item movements endpoint
        $this->withFactory1()->getJson("/api/v1/items/{$fabric['id']}/movements?stock_bucket=normal")
            ->assertOk()
            ->assertJsonCount(3, 'data');
    }

    public function test_shop_floor_issue_and_stock_adjustments(): void
    {
        $thread = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'خيط أسود',
            'type' => 'supply',
            'unit' => 'cone',
            'default_cost_price' => '25.00',
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $thread['id'],
            'adjustment_type' => 'opening_stock',
            'quantity' => '100.000',
            'unit_cost' => '25.00',
            'adjustment_date' => '2026-12-01',
        ])->assertStatus(201);

        // Bulk shop-floor issue of 20 cones
        $issue = $this->withFactory1()->postJson('/api/v1/shop-floor-issues', [
            'issue_date' => '2026-12-20',
            'notes' => 'صرف خيوط لصالة الأوفر',
            'items' => [['item_id' => $thread['id'], 'quantity' => '20.000']],
        ])->assertStatus(201)
            ->assertJsonPath('data.issue_number', 'ISS-000001')
            ->assertJsonPath('data.items.0.total_cost', '500.00')
            ->json('data');

        $this->withFactory1()->getJson("/api/v1/items/{$thread['id']}")
            ->assertOk()->assertJsonPath('data.current_stock', '80.000');

        // Count correction down to 72 (shortage of 8)
        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $thread['id'],
            'adjustment_type' => 'count_correction',
            'quantity' => '72.000',
            'adjustment_date' => '2026-12-21',
        ])->assertStatus(201)
            ->assertJsonPath('data.diff_qty', '-8.000')
            ->assertJsonPath('data.total_cost', '200.00');

        // Count correction up to 75 (surplus of 3)
        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $thread['id'],
            'adjustment_type' => 'count_correction',
            'quantity' => '75.000',
            'adjustment_date' => '2026-12-22',
        ])->assertStatus(201)
            ->assertJsonPath('data.diff_qty', '3.000');

        // Damaged repair & writeoff
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $this->app->make(StockBucketServiceInterface::class)
            ->receiveDamaged((int) $thread['id'], '5.000', '25.00', 'test', 1, 1);
        $this->app->make(DamagedLotLedgerService::class)
            ->receiveLot((int) $thread['id'], 'test', 1, '5.000', '25.00', '2026-12-22');

        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $thread['id'],
            'adjustment_type' => 'repair_to_normal',
            'quantity' => '2.000',
            'adjustment_date' => '2026-12-23',
        ])->assertStatus(201);

        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $thread['id'],
            'adjustment_type' => 'damaged_writeoff',
            'quantity' => '3.000',
            'adjustment_date' => '2026-12-23',
        ])->assertStatus(201);

        $this->withFactory1()->getJson("/api/v1/items/{$thread['id']}")
            ->assertOk()
            ->assertJsonPath('data.current_stock', '77.000')
            ->assertJsonPath('data.damaged_stock', '0.000');

        // Cancel shop floor issue restores 20 cones -> 97.000
        $this->withFactory1()->postJson("/api/v1/shop-floor-issues/{$issue['id']}/cancel")
            ->assertOk()->assertJsonPath('data.status', 'cancelled');

        $this->withFactory1()->getJson("/api/v1/items/{$thread['id']}")
            ->assertOk()->assertJsonPath('data.current_stock', '97.000');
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
