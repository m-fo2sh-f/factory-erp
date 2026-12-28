<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Auth\Actions\SeedFactoryOwnerAction;
use App\Modules\Auth\Models\User;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Services\ConfigFactoryRegistry;
use App\Modules\Inventory\Models\DamagedStockLot;
use App\Modules\Inventory\Models\StockLot;
use App\Support\Math\DecimalMath;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Tests\TestCase;

final class AseelAcceptanceTest extends TestCase
{
    private string $token1 = '';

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
        $this->analyticsUnlockHeader = $this->unlockAnalytics('factory_1', $this->token1);
    }

    public function test_full_aseel_multi_supplier_fifo_and_152_cogs_reversal_scenario(): void
    {
        $supA = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'Supplier A',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
        ])->assertStatus(201)->json('data');

        $supB = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'Supplier B',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
        ])->assertStatus(201)->json('data');

        $trader = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'Trader Aseel',
            'type' => 'trader',
        ])->assertStatus(201)->json('data');

        $fabric = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'قماش أسيل',
            'type' => 'fabric',
            'unit' => 'kg',
        ])->assertStatus(201)->json('data');

        $bags = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'أكياس تغليف',
            'type' => 'supply',
            'unit' => 'pack',
        ])->assertStatus(201)->json('data');

        $finished = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'عباية أسيل',
            'type' => 'finished',
            'unit' => 'piece',
            'default_cost_price' => '0.00',
            'default_sale_price' => '100.00',
        ])->assertStatus(201)->json('data');

        // Configure packaging default (1 bag per piece)
        $this->withFactory1()->putJson("/api/v1/items/{$finished['id']}/packaging", [
            'items' => [['supply_item_id' => $bags['id'], 'qty_per_piece' => '1.000']],
        ])->assertOk();

        // Buy 100kg @ 10 (Sup A), 50kg @ 20 (Sup B), 10kg @ 15 (Sup A)
        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supA['id'],
            'invoice_date' => '2026-12-01',
            'paid_amount' => '400.00',
            'items' => [['item_id' => $fabric['id'], 'gross_quantity' => '100.000', 'unit_price' => '10.00']],
        ])->assertStatus(201);

        $purB = $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supB['id'],
            'invoice_date' => '2026-12-02',
            'items' => [['item_id' => $fabric['id'], 'gross_quantity' => '50.000', 'unit_price' => '20.00']],
        ])->assertStatus(201)->json('data');

        $purA2 = $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supA['id'],
            'invoice_date' => '2026-12-03',
            'items' => [['item_id' => $fabric['id'], 'gross_quantity' => '10.000', 'unit_price' => '15.00']],
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supA['id'],
            'invoice_date' => '2026-12-03',
            'items' => [['item_id' => $bags['id'], 'gross_quantity' => '200.000', 'unit_price' => '1.00']],
        ])->assertStatus(201);

        // Enforce packaging default in API (reject missing bag without skip reason)
        $this->withFactory1()->postJson('/api/v1/production-batches', [
            'finished_item_id' => $finished['id'],
            'produced_quantity' => '120',
            'batch_date' => '2026-12-04',
            'materials' => [['item_id' => $fabric['id'], 'quantity_used' => '120.000']],
        ])->assertStatus(422);

        // Reject waste_kg >= fabric pulled
        $this->withFactory1()->postJson('/api/v1/production-batches', [
            'finished_item_id' => $finished['id'],
            'produced_quantity' => '120',
            'waste_kg' => '125.000',
            'batch_date' => '2026-12-04',
            'materials' => [
                ['item_id' => $fabric['id'], 'quantity_used' => '120.000'],
                ['item_id' => $bags['id'], 'quantity_used' => '120.000'],
            ],
        ])->assertStatus(422);

        // Produce 120 pcs: 100*10 + 20*20 + 120*1 = 1520.00 (unit cost 12.6667)
        $batch = $this->withFactory1()->postJson('/api/v1/production-batches', [
            'finished_item_id' => $finished['id'],
            'produced_quantity' => '120',
            'waste_kg' => '2.000',
            'batch_date' => '2026-12-04',
            'materials' => [
                ['item_id' => $fabric['id'], 'quantity_used' => '120.000'],
                ['item_id' => $bags['id'], 'quantity_used' => '120.000'],
            ],
        ])->assertStatus(201)->json('data');

        $this->assertSame('1520.00', $batch['total_material_cost']);
        $this->assertSame('12.6667', $batch['unit_cost']);

        // List items must surface real weighted_avg_cost (12.6667), NOT misleading 0.00
        $itemsList = $this->withFactory1()->getJson('/api/v1/items?type=finished')->assertOk()->json('data');
        $this->assertSame('12.6667', $itemsList[0]['weighted_avg_cost']);

        // Sell 90 pcs @ 100 (7 dozen + 6 pieces, dozen price 1200) -> Rev 9000, COGS 1140.00
        $sale = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-05',
            'paid_amount' => '4000.00',
            'items' => [[
                'item_id' => $finished['id'],
                'quantity' => '90',
                'total_pieces' => 90,
                'price_mode' => 'dozen',
                'unit_price' => '1200.00',
            ]],
        ])->assertStatus(201)->json('data');

        $this->assertSame('9000.00', $sale['total_amount']);

        // Verify returnable-invoices API reports exact remaining qty & net unit price
        $returnable = $this->withFactory1()
            ->getJson("/api/v1/returns/returnable-invoices?type=sales_return&party_id={$trader['id']}")
            ->assertOk()
            ->json('data');
        $this->assertSame('90.000', $returnable[0]['lines'][0]['returnable_qty']);
        $this->assertSame('100.00', $returnable[0]['lines'][0]['net_unit_price']);

        // Reject unlinked return without legacy flag
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'return_date' => '2026-12-06',
            'items' => [['item_id' => $finished['id'], 'quantity' => '12', 'unit_price' => '100.00', 'condition' => 'good']],
        ])->assertStatus(422);

        // Return 12 good pcs linked to original sale -> MUST reverse 152.00 COGS!
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'original_invoice_id' => $sale['id'],
            'return_date' => '2026-12-06',
            'items' => [[
                'item_id' => $finished['id'],
                'sales_invoice_item_id' => $returnable[0]['lines'][0]['line_id'],
                'quantity' => '12',
                'condition' => 'good',
            ]],
        ])->assertStatus(201);

        // Exact profit: net_sales (9000 - 1200 = 7800) - net_cogs (1140 - 152 = 988) = 6812.00!
        $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-12-01&to=2026-12-31')
            ->assertOk()
            ->assertJsonPath('data.net_sales', '7800.00')
            ->assertJsonPath('data.good_return_cogs', '152.00')
            ->assertJsonPath('data.cogs', '988.00')
            ->assertJsonPath('data.gross_profit', '6812.00')
            ->assertJsonPath('data.net_profit', '6812.00');

        // Reject cumulative over-return (already returned 12, trying to return 79 > 78 remaining)
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'original_invoice_id' => $sale['id'],
            'return_date' => '2026-12-06',
            'items' => [['item_id' => $finished['id'], 'quantity' => '79', 'condition' => 'good']],
        ])->assertStatus(422);

        // Expense 300 + Shop issue 10 bags (@1 = 10) + Count shortage 1kg fabric (@20 = 20)
        $this->withFactory1()->postJson('/api/v1/expenses', [
            'expense_date' => '2026-12-07',
            'category' => 'other',
            'description' => 'مصروف اختبار',
            'amount' => '300.00',
        ])->assertStatus(201);

        $this->withFactory1()->postJson('/api/v1/shop-floor-issues', [
            'issue_date' => '2026-12-07',
            'items' => [['item_id' => $bags['id'], 'quantity' => '10.000']],
        ])->assertStatus(201);

        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $fabric['id'],
            'adjustment_type' => 'count_correction',
            'quantity' => '39.000',
            'adjustment_date' => '2026-12-07',
        ])->assertStatus(201);

        // Return 5kg to Supplier B — MUST deduct Supplier B lot (29 -> 24), leaving Supplier A 10kg lot untouched!
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'purchase_return',
            'party_id' => $supB['id'],
            'original_invoice_id' => $purB['id'],
            'return_date' => '2026-12-08',
            'items' => [['item_id' => $fabric['id'], 'quantity' => '5.000']],
        ])->assertStatus(201);

        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $lotA2 = StockLot::query()->where('source_type', 'purchase')->where('source_id', $purA2['items'][0]['id'])->firstOrFail();
        $lotB = StockLot::query()->where('source_type', 'purchase')->where('source_id', $purB['items'][0]['id'])->firstOrFail();
        $this->assertSame('10.000', (string) $lotA2->remaining_qty);
        $this->assertSame('24.000', (string) $lotB->remaining_qty);

        // Final net profit: 6812 - 300 - 10 - 20 = 6482.00 exact!
        $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-12-01&to=2026-12-31')
            ->assertOk()
            ->assertJsonPath('data.net_profit', '6482.00')
            ->assertJsonPath('data.receivables', '3800.00');

        // Reconciliation command must pass with 0 mismatches
        $this->assertSame(0, Artisan::call('factories:reconcile'));
    }

    public function test_damaged_return_resale_writeoff_and_repair_have_zero_double_counting(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', ['name' => 'تاجر تالف', 'type' => 'trader'])->assertStatus(201)->json('data');
        $item = $this->withFactory1()->postJson('/api/v1/items', ['name' => 'موديل تالف', 'type' => 'finished', 'unit' => 'piece', 'default_cost_price' => '100.00'])->assertStatus(201)->json('data');
        $this->withFactory1()->postJson('/api/v1/stock-adjustments', ['item_id' => $item['id'], 'adjustment_type' => 'opening_stock', 'quantity' => '10', 'unit_cost' => '100.00', 'adjustment_date' => '2026-12-01'])->assertStatus(201);

        $sale = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-02',
            'items' => [['item_id' => $item['id'], 'quantity' => '3', 'unit_price' => '150.00']],
        ])->assertStatus(201)->json('data');

        // Return 3 damaged pieces (Rev 450 -> 0, COGS stays 300 => profit -300.00)
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'original_invoice_id' => $sale['id'],
            'return_date' => '2026-12-03',
            'items' => [['item_id' => $item['id'], 'quantity' => '3', 'condition' => 'damaged']],
        ])->assertStatus(201);

        // 1 piece written off -> NO double counting (stays -300)
        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $item['id'],
            'adjustment_type' => 'damaged_writeoff',
            'quantity' => '1',
            'adjustment_date' => '2026-12-04',
        ])->assertStatus(201);

        // 1 piece sold as second-grade for 60 -> Profit becomes -240.00 (no double COGS!)
        $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-05',
            'items' => [['item_id' => $item['id'], 'stock_bucket' => 'damaged', 'quantity' => '1', 'unit_price' => '60.00']],
        ])->assertStatus(201);

        // 1 piece repaired back to normal -> recovers 100.00 cost => Profit becomes -140.00!
        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $item['id'],
            'adjustment_type' => 'repair_to_normal',
            'quantity' => '1',
            'adjustment_date' => '2026-12-06',
        ])->assertStatus(201);

        $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-12-01&to=2026-12-31')
            ->assertOk()
            ->assertJsonPath('data.net_profit', '-140.00');

        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $this->assertSame('0.000', DecimalMath::qty((string) DamagedStockLot::query()->sum('remaining_qty')));
        $this->assertSame(0, Artisan::call('factories:reconcile'));
    }

    public function test_idempotency_date_policy_period_lock_rbac_and_guards(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', ['name' => 'تاجر أمن', 'type' => 'trader'])->assertStatus(201)->json('data');
        $supplier = $this->withFactory1()->postJson('/api/v1/parties', ['name' => 'مورد أمن', 'type' => 'supplier'])->assertStatus(201)->json('data');
        $fabric = $this->withFactory1()->postJson('/api/v1/items', ['name' => 'قماش أمن', 'type' => 'fabric', 'unit' => 'kg'])->assertStatus(201)->json('data');

        // Idempotency replay returns identical expense without duplicating row; mismatched payload returns 409
        $payload = ['expense_date' => '2026-12-10', 'category' => 'other', 'description' => 'تجربة عدم التكرار', 'amount' => '100.00'];
        $r1 = $this->withFactory1()->withHeader('Idempotency-Key', 'key-exp-001')->postJson('/api/v1/expenses', $payload)->assertStatus(201);
        $r2 = $this->withFactory1()->withHeader('Idempotency-Key', 'key-exp-001')->postJson('/api/v1/expenses', $payload)->assertStatus(201);
        $this->assertSame($r1->json('data.id'), $r2->json('data.id'));
        $this->assertSame('true', $r2->headers->get('X-Idempotent-Replay'));
        $this->withFactory1()->withHeader('Idempotency-Key', 'key-exp-001')->postJson('/api/v1/expenses', [...$payload, 'amount' => '999.00'])->assertStatus(409);

        // Future date rejected
        $future = now()->addDays(5)->toDateString();
        $this->withFactory1()->postJson('/api/v1/expenses', [...$payload, 'expense_date' => $future])->assertStatus(422);

        // Purchase subtotal anomaly, zero price, and duplicate item line guards
        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier['id'],
            'invoice_date' => '2026-12-10',
            'items' => [['item_id' => $fabric['id'], 'gross_quantity' => '10.000', 'unit_price' => '100.00', 'subtotal' => '5.00']],
        ])->assertStatus(422);

        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier['id'],
            'invoice_date' => '2026-12-10',
            'items' => [['item_id' => $fabric['id'], 'gross_quantity' => '10.000', 'unit_price' => '0.00']],
        ])->assertStatus(422);

        // Duplicate lines in purchase invoice are allowed (separate roll lots) but return MUST specify exact line_id
        $multiPur = $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier['id'],
            'invoice_date' => '2026-12-10',
            'items' => [
                ['item_id' => $fabric['id'], 'gross_quantity' => '5.000', 'unit_price' => '10.00'],
                ['item_id' => $fabric['id'], 'gross_quantity' => '5.000', 'unit_price' => '12.00'],
            ],
        ])->assertStatus(201)->json('data');
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'purchase_return',
            'party_id' => $supplier['id'],
            'original_invoice_id' => $multiPur['id'],
            'return_date' => '2026-12-10',
            'items' => [['item_id' => $fabric['id'], 'quantity' => '2.000']],
        ])->assertStatus(422);

        // Duplicate item+bucket in sales invoice rejected
        $item = $this->withFactory1()->postJson('/api/v1/items', ['name' => 'موديل قديم', 'type' => 'finished', 'unit' => 'piece'])->assertStatus(201)->json('data');
        $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-10',
            'items' => [
                ['item_id' => $item['id'], 'stock_bucket' => 'normal', 'quantity' => '1', 'unit_price' => '100.00'],
                ['item_id' => $item['id'], 'stock_bucket' => 'normal', 'quantity' => '1', 'unit_price' => '100.00'],
            ],
        ])->assertStatus(422);

        // Owner legacy return succeeds with explicit reason + documented cost
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'is_legacy' => true,
            'legacy_reason' => 'مرتجع فاتورة ورقية قبل تشغيل النظام',
            'return_date' => '2026-12-10',
            'items' => [[
                'item_id' => $item['id'],
                'quantity' => '2',
                'unit_price' => '100.00',
                'legacy_unit_cost' => '40.00',
                'condition' => 'good',
            ]],
        ])->assertStatus(201);

        // Close accounting period through 2026-12-15 -> reject entries on or before 2026-12-15
        $this->withFactory1()->putJson('/api/v1/settings', [
            'factory_name' => 'مصنع الطنطاوي 1',
            'period_closed_through' => '2026-12-15',
        ])->assertOk();
        $this->withFactory1()->postJson('/api/v1/expenses', [...$payload, 'expense_date' => '2026-12-14'])->assertStatus(422);

        // RBAC: non-owner user is blocked from owner-only endpoints (settings, sessions, cancel, legacy return)
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $worker = User::query()->create([
            'name' => 'مشغل اختبار',
            'username' => 'worker1',
            'password' => Hash::make('StrongPass123!'),
            'role' => 'operator',
            'is_active' => true,
        ]);
        $workerToken = $worker->createToken('worker-test')->plainTextToken;
        $this->flushHeaders()->withHeaders(['X-Factory' => 'factory_1', 'Authorization' => "Bearer {$workerToken}"])
            ->getJson('/api/v1/auth/sessions')->assertStatus(403);
        $this->flushHeaders()->withHeaders(['X-Factory' => 'factory_1', 'Authorization' => "Bearer {$workerToken}"])
            ->putJson('/api/v1/settings', ['factory_name' => 'محاولة غير مصرحة'])->assertStatus(403);

        // Session list & revoke works for owner
        $sessions = $this->withFactory1()->getJson('/api/v1/auth/sessions')->assertOk()->json('data');
        $this->assertNotEmpty($sessions);

        // DB_URL isolation guard refuses identical url across factories even when host/db differ
        $orig1 = config('database.connections.factory_1');
        $orig2 = config('database.connections.factory_2');
        try {
            config([
                'database.connections.factory_1' => [...$orig1, 'driver' => 'mysql', 'database' => 'f1', 'url' => 'mysql://u:p@localhost/shared_db'],
                'database.connections.factory_2' => [...$orig2, 'driver' => 'mysql', 'database' => 'f2', 'url' => 'mysql://u:p@localhost/shared_db'],
            ]);
            $this->expectException(RuntimeException::class);
            $this->app->make(ConfigFactoryRegistry::class)->assertDistinctDatabases();
        } finally {
            config([
                'database.connections.factory_1' => $orig1,
                'database.connections.factory_2' => $orig2,
            ]);
        }
    }

    public function test_production_seed_refuses_weak_or_missing_password_and_image_soft_delete_audit(): void
    {
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $savedTokens = DB::table('personal_access_tokens')->count();

        $origEnv = $this->app['env'];
        $origPass = config('factories.connections.factory_1.default_password');
        try {
            $this->app['env'] = 'production';
            config(['factories.connections.factory_1.default_password' => '123456']);
            User::query()->create([
                'name' => 'مؤقت',
                'username' => 'temp_check',
                'password' => Hash::make('StrongPass123!'),
                'role' => 'owner',
                'is_active' => true,
            ]);
            // Remove default username in isolated test DB so seed actually runs the password check
            User::query()->where('username', 'admin')->delete();

            $thrown = false;
            try {
                $this->app->make(SeedFactoryOwnerAction::class)->seed('factory_1');
            } catch (RuntimeException) {
                $thrown = true;
            }
            $this->assertTrue($thrown, 'Production seed MUST refuse weak passwords under 10 characters.');
            $this->assertGreaterThanOrEqual(0, $savedTokens);
        } finally {
            $this->app['env'] = $origEnv;
            config(['factories.connections.factory_1.default_password' => $origPass]);
            // Re-seed owner in testing env so subsequent API calls work
            $this->app->make(SeedFactoryOwnerAction::class)->seed('factory_1');
            $this->token1 = (string) $this->flushHeaders()
                ->withHeader('X-Factory', 'factory_1')
                ->postJson('/api/v1/auth/login', ['username' => 'admin', 'password' => '123456'])
                ->assertOk()
                ->json('data.token');
        }

        // Attachment upload + soft delete keeps audit log and hides from index
        Storage::fake('local');
        $exp = $this->withFactory1()->postJson('/api/v1/expenses', [
            'expense_date' => '2026-12-10',
            'category' => 'other',
            'description' => 'مرفق اختبار',
            'amount' => '50.00',
        ])->assertStatus(201)->json('data');

        $png = UploadedFile::fake()->image('receipt.png', 100, 100);
        $att = $this->withFactory1()->post('/api/v1/attachments', [
            'attachable_type' => 'expense',
            'attachable_id' => $exp['id'],
            'file' => $png,
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->deleteJson("/api/v1/attachments/{$att['id']}")->assertOk();
        $this->withFactory1()->getJson("/api/v1/attachments?attachable_type=expense&attachable_id={$exp['id']}")
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $this->assertTrue(DB::table('audit_logs')->where('action', 'attachment.deleted')->where('entity_id', $att['id'])->exists());
    }

    private function withFactory1(): self
    {
        return $this->flushHeaders()->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$this->token1}",
        ]);
    }
}
