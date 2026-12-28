<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Auth\Models\User;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Inventory\Models\DamagedStockLot;
use App\Modules\Inventory\Models\StockLot;
use App\Modules\Returns\Models\ReturnDocument;
use App\Support\Math\DecimalMath;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class Loop2AcceptanceTest extends TestCase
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

    public function test_mandatory_atomic_idempotency_scoping_in_progress_and_cleanup(): void
    {
        $payload = ['expense_date' => '2026-12-10', 'category' => 'other', 'description' => 'قفل ذري', 'amount' => '120.00'];

        // Missing Idempotency-Key MUST be rejected (422)
        $this->autoIdempotencyKey = false;
        $this->withFactory1()->postJson('/api/v1/expenses', $payload)->assertStatus(422);
        // Too-short key rejected (422)
        $this->withFactory1()->withHeader('Idempotency-Key', 'abc')->postJson('/api/v1/expenses', $payload)->assertStatus(422);
        $this->autoIdempotencyKey = true;

        // First call succeeds, second replays exact id, different payload returns 409
        $r1 = $this->withFactory1()->withHeader('Idempotency-Key', 'loop2-key-0001')->postJson('/api/v1/expenses', $payload)->assertStatus(201);
        $r2 = $this->withFactory1()->withHeader('Idempotency-Key', 'loop2-key-0001')->postJson('/api/v1/expenses', $payload)->assertStatus(201);
        $this->assertSame($r1->json('data.id'), $r2->json('data.id'));
        $this->assertSame('true', $r2->headers->get('X-Idempotent-Replay'));
        $this->withFactory1()->withHeader('Idempotency-Key', 'loop2-key-0001')->postJson('/api/v1/expenses', [...$payload, 'amount' => '555.00'])->assertStatus(409);

        // Concurrent in_progress reservation returns 409
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $inFlightHash = hash('sha256', (string) json_encode($payload));
        DB::table('idempotency_keys')->insert([
            'factory_key' => 'factory_1',
            'user_id' => 1,
            'idempotency_key' => 'loop2-inflight-01',
            'method' => 'POST',
            'path' => '/api/v1/expenses',
            'request_hash' => $inFlightHash,
            'status' => 'in_progress',
            'locked_at' => now(),
            'response_status' => 0,
            'response_body' => '',
            'created_at' => now(),
            'expires_at' => now()->addDays(7),
        ]);
        $this->withFactory1()->withHeader('Idempotency-Key', 'loop2-inflight-01')->postJson('/api/v1/expenses', $payload)->assertStatus(409);

        // Expired cleanup removes old keys cleanly
        DB::table('idempotency_keys')->where('idempotency_key', 'loop2-key-0001')->update(['expires_at' => now()->subDay()]);
        $this->assertSame(0, Artisan::call('factories:cleanup-idempotency'));
        $this->assertFalse(DB::table('idempotency_keys')->where('idempotency_key', 'loop2-key-0001')->exists());
    }

    public function test_jan_closed_block_and_open_period_cancel_reversal_in_feb_and_monotone_reopen(): void
    {
        Carbon::setTestNow('2026-02-10 12:00:00');
        try {
            $trader = $this->withFactory1()->postJson('/api/v1/parties', ['name' => 'تاجر فترتين', 'type' => 'trader'])->assertStatus(201)->json('data');
            $item = $this->withFactory1()->postJson('/api/v1/items', ['name' => 'موديل فترة', 'type' => 'finished', 'unit' => 'piece', 'default_cost_price' => '40.00'])->assertStatus(201)->json('data');
            $this->withFactory1()->postJson('/api/v1/stock-adjustments', ['item_id' => $item['id'], 'adjustment_type' => 'opening_stock', 'quantity' => '20', 'unit_cost' => '40.00', 'adjustment_date' => '2026-01-02'])->assertStatus(201);

            $saleJan = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
                'party_id' => $trader['id'],
                'invoice_date' => '2026-01-15',
                'items' => [['item_id' => $item['id'], 'quantity' => '10', 'unit_price' => '100.00']],
            ])->assertStatus(201)->json('data');

            // Open Jan cancelled in Feb -> Jan profit MUST remain +600.00, Feb MUST carry -600.00 reversal!
            $this->withFactory1()->postJson("/api/v1/sales-invoices/{$saleJan['id']}/cancel")->assertOk();
            $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-01-01&to=2026-01-31')
                ->assertOk()
                ->assertJsonPath('data.net_sales', '1000.00')
                ->assertJsonPath('data.net_profit', '600.00');
            $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-02-01&to=2026-02-28')
                ->assertOk()
                ->assertJsonPath('data.net_sales', '-1000.00')
                ->assertJsonPath('data.net_profit', '-600.00');
            $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-01-01&to=2026-02-28')
                ->assertOk()
                ->assertJsonPath('data.net_profit', '0.00');

            // Create another Jan sale, then close Jan through 2026-01-31 -> cancel MUST be blocked (422)
            $saleJan2 = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
                'party_id' => $trader['id'],
                'invoice_date' => '2026-01-20',
                'items' => [['item_id' => $item['id'], 'quantity' => '5', 'unit_price' => '100.00']],
            ])->assertStatus(201)->json('data');
            $this->withFactory1()->putJson('/api/v1/settings', [
                'factory_name' => 'مصنع 1',
                'period_closed_through' => '2026-01-31',
            ])->assertOk();
            $this->withFactory1()->postJson("/api/v1/sales-invoices/{$saleJan2['id']}/cancel")->assertStatus(422);

            // Reopening period without reason rejected; with explicit reason audited
            $this->withFactory1()->putJson('/api/v1/settings', [
                'factory_name' => 'مصنع 1',
                'period_closed_through' => '2026-01-10',
            ])->assertStatus(422);
            $this->withFactory1()->putJson('/api/v1/settings', [
                'factory_name' => 'مصنع 1',
                'period_closed_through' => null,
                'reopen_reason' => 'مراجعة محاسبية معتمدة من صاحب المصنع لإعادة فتح يناير',
            ])->assertOk();

            $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
            $switcher->useFactory('factory_1');
            $this->assertTrue(DB::table('audit_logs')->where('action', 'settings.period_reopened')->exists());
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_partial_sales_return_crosses_two_lots_with_exact_allocation_cogs_and_date_guard(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', ['name' => 'تاجر شريحتين', 'type' => 'trader'])->assertStatus(201)->json('data');
        $item = $this->withFactory1()->postJson('/api/v1/items', ['name' => 'منتج شريحتين', 'type' => 'finished', 'unit' => 'piece'])->assertStatus(201)->json('data');

        // Lot 1: 4 pcs @ 10.00 = 40.00; Lot 2: 6 pcs @ 20.00 = 120.00
        $this->withFactory1()->postJson('/api/v1/stock-adjustments', ['item_id' => $item['id'], 'adjustment_type' => 'opening_stock', 'quantity' => '4', 'unit_cost' => '10.00', 'adjustment_date' => '2026-12-01'])->assertStatus(201);
        $this->withFactory1()->postJson('/api/v1/stock-adjustments', ['item_id' => $item['id'], 'adjustment_type' => 'opening_stock', 'quantity' => '6', 'unit_cost' => '20.00', 'adjustment_date' => '2026-12-02'])->assertStatus(201);

        // Sell all 10 pcs @ 50 -> Revenue 500, COGS 160 (avg 16.00)
        $sale = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-10',
            'items' => [['item_id' => $item['id'], 'quantity' => '10', 'unit_price' => '50.00']],
        ])->assertStatus(201)->json('data');
        $this->assertSame('160.00', $sale['total_cogs']);

        // Reject return_date BEFORE original invoice date
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'original_invoice_id' => $sale['id'],
            'return_date' => '2026-12-09',
            'items' => [['item_id' => $item['id'], 'quantity' => '3', 'condition' => 'good']],
        ])->assertStatus(422);

        // Return 1: 3 pcs -> exact Lot 1: 3 * 10 = 30.00 (NOT 48.00 avg!)
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'original_invoice_id' => $sale['id'],
            'return_date' => '2026-12-11',
            'items' => [['item_id' => $item['id'], 'quantity' => '3', 'condition' => 'good']],
        ])->assertStatus(201);
        $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-12-01&to=2026-12-31')
            ->assertOk()->assertJsonPath('data.good_return_cogs', '30.00');

        // Return 2: 3 pcs crossing Lot 1 (1 * 10) + Lot 2 (2 * 20) = 50.00 exact! (Total reversed = 80.00)
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'original_invoice_id' => $sale['id'],
            'return_date' => '2026-12-12',
            'items' => [['item_id' => $item['id'], 'quantity' => '3', 'condition' => 'good']],
        ])->assertStatus(201);
        $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-12-01&to=2026-12-31')
            ->assertOk()->assertJsonPath('data.good_return_cogs', '80.00');

        // Return 3: remaining 4 pcs from Lot 2 = 80.00 (Total reversed = 160.00 exact!)
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'original_invoice_id' => $sale['id'],
            'return_date' => '2026-12-13',
            'items' => [['item_id' => $item['id'], 'quantity' => '4', 'condition' => 'good']],
        ])->assertStatus(201);
        $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-12-01&to=2026-12-31')
            ->assertOk()->assertJsonPath('data.good_return_cogs', '160.00')->assertJsonPath('data.net_profit', '0.00');
    }

    public function test_legacy_and_multiline_purchase_return_never_leak_across_suppliers(): void
    {
        $supA = $this->withFactory1()->postJson('/api/v1/parties', ['name' => 'Sup A', 'type' => 'supplier'])->assertStatus(201)->json('data');
        $supB = $this->withFactory1()->postJson('/api/v1/parties', ['name' => 'Sup B', 'type' => 'supplier'])->assertStatus(201)->json('data');
        $fabric = $this->withFactory1()->postJson('/api/v1/items', ['name' => 'قماش صارم', 'type' => 'fabric', 'unit' => 'kg'])->assertStatus(201)->json('data');

        $purA = $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supA['id'],
            'invoice_date' => '2026-12-01',
            'items' => [['item_id' => $fabric['id'], 'gross_quantity' => '10.000', 'unit_price' => '10.00']],
        ])->assertStatus(201)->json('data');
        $purB = $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supB['id'],
            'invoice_date' => '2026-12-02',
            'items' => [['item_id' => $fabric['id'], 'gross_quantity' => '10.000', 'unit_price' => '20.00']],
        ])->assertStatus(201)->json('data');

        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $lotA = StockLot::query()->where('source_type', 'purchase')->where('source_id', $purA['items'][0]['id'])->firstOrFail();
        $lotB = StockLot::query()->where('source_type', 'purchase')->where('source_id', $purB['items'][0]['id'])->firstOrFail();

        // Legacy purchase return without original_lot_id -> 422
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'purchase_return',
            'party_id' => $supB['id'],
            'is_legacy' => true,
            'legacy_reason' => 'مرتجع فاتورة قديمة بدون ربط دفعة',
            'return_date' => '2026-12-05',
            'items' => [['item_id' => $fabric['id'], 'quantity' => '2.000', 'unit_price' => '20.00']],
        ])->assertStatus(422);

        // Legacy purchase return referencing Sup A's lot while returning to Sup B -> 422
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'purchase_return',
            'party_id' => $supB['id'],
            'is_legacy' => true,
            'legacy_reason' => 'مرتجع فاتورة قديمة بمحاولة سحب مورد آخر',
            'return_date' => '2026-12-05',
            'items' => [['item_id' => $fabric['id'], 'original_lot_id' => $lotA->id, 'quantity' => '2.000', 'unit_price' => '20.00']],
        ])->assertStatus(422);

        // Multi-line purchase return hitting same lot cumulatively > remaining -> 422
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'purchase_return',
            'party_id' => $supB['id'],
            'original_invoice_id' => $purB['id'],
            'return_date' => '2026-12-05',
            'items' => [
                ['item_id' => $fabric['id'], 'purchase_invoice_item_id' => $purB['items'][0]['id'], 'quantity' => '6.000'],
                ['item_id' => $fabric['id'], 'purchase_invoice_item_id' => $purB['items'][0]['id'], 'quantity' => '6.000'],
            ],
        ])->assertStatus(422);

        // Verify Lot A untouched
        $this->assertSame('10.000', (string) StockLot::query()->findOrFail($lotA->id)->remaining_qty);
        $this->assertSame('10.000', (string) StockLot::query()->findOrFail($lotB->id)->remaining_qty);

        // Supplier-lots API returns only B's lot for B
        $bLots = $this->withFactory1()->getJson("/api/v1/returns/supplier-lots?party_id={$supB['id']}&item_id={$fabric['id']}")->assertOk()->json('data');
        $this->assertCount(1, $bLots);
        $this->assertSame($lotB->id, $bLots[0]['id']);
    }

    public function test_exact_packaging_quantity_enforcement_and_full_damaged_cancel_cycle(): void
    {
        $fabric = $this->withFactory1()->postJson('/api/v1/items', ['name' => 'قماش وصفة', 'type' => 'fabric', 'unit' => 'kg'])->assertStatus(201)->json('data');
        $bags = $this->withFactory1()->postJson('/api/v1/items', ['name' => 'أكياس وصفة', 'type' => 'supply', 'unit' => 'pack'])->assertStatus(201)->json('data');
        $fin = $this->withFactory1()->postJson('/api/v1/items', ['name' => 'عباية وصفة', 'type' => 'finished', 'unit' => 'piece'])->assertStatus(201)->json('data');
        $trader = $this->withFactory1()->postJson('/api/v1/parties', ['name' => 'تاجر دورة تالف', 'type' => 'trader'])->assertStatus(201)->json('data');

        $this->withFactory1()->postJson('/api/v1/stock-adjustments', ['item_id' => $fabric['id'], 'adjustment_type' => 'opening_stock', 'quantity' => '200', 'unit_cost' => '10.00', 'adjustment_date' => '2026-12-01'])->assertStatus(201);
        $this->withFactory1()->postJson('/api/v1/stock-adjustments', ['item_id' => $bags['id'], 'adjustment_type' => 'opening_stock', 'quantity' => '200', 'unit_cost' => '1.00', 'adjustment_date' => '2026-12-01'])->assertStatus(201);
        $this->withFactory1()->putJson("/api/v1/items/{$fin['id']}/packaging", ['items' => [['supply_item_id' => $bags['id'], 'qty_per_piece' => '1.000']]])->assertOk();

        // Pulling 119 bags for 120 pieces MUST be rejected (422)
        $this->withFactory1()->postJson('/api/v1/production-batches', [
            'finished_item_id' => $fin['id'],
            'produced_quantity' => '120',
            'batch_date' => '2026-12-02',
            'materials' => [
                ['item_id' => $fabric['id'], 'quantity_used' => '100'],
                ['item_id' => $bags['id'], 'quantity_used' => '119'],
            ],
        ])->assertStatus(422);

        // Pulling exact 120 bags succeeds (unit_cost = (1000+120)/120 = 9.3333)
        $this->withFactory1()->postJson('/api/v1/production-batches', [
            'finished_item_id' => $fin['id'],
            'produced_quantity' => '120',
            'batch_date' => '2026-12-02',
            'materials' => [
                ['item_id' => $fabric['id'], 'quantity_used' => '100'],
                ['item_id' => $bags['id'], 'quantity_used' => '120'],
            ],
        ])->assertStatus(201);

        $sale = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-03',
            'items' => [['item_id' => $fin['id'], 'quantity' => '3', 'unit_price' => '50.00']],
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'original_invoice_id' => $sale['id'],
            'return_date' => '2026-12-04',
            'items' => [['item_id' => $fin['id'], 'quantity' => '3', 'condition' => 'damaged']],
        ])->assertStatus(201);

        // Cancel second-grade sale restores exact damaged_stock_lot remaining_qty & unit_cost (NOT 0.00!)
        $dmgSale = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-05',
            'items' => [['item_id' => $fin['id'], 'stock_bucket' => 'damaged', 'quantity' => '1', 'unit_price' => '20.00']],
        ])->assertStatus(201)->json('data');
        $this->withFactory1()->postJson("/api/v1/sales-invoices/{$dmgSale['id']}/cancel")->assertOk();

        // Repair & cancel repair restores exact lot
        $rep = $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $fin['id'],
            'adjustment_type' => 'repair_to_normal',
            'quantity' => '1',
            'adjustment_date' => '2026-12-06',
        ])->assertStatus(201)->json('data');
        $this->withFactory1()->postJson("/api/v1/stock-adjustments/{$rep['id']}/cancel")->assertOk();

        // Writeoff & cancel writeoff restores exact lot
        $wo = $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $fin['id'],
            'adjustment_type' => 'damaged_writeoff',
            'quantity' => '1',
            'adjustment_date' => '2026-12-06',
        ])->assertStatus(201)->json('data');
        $this->withFactory1()->postJson("/api/v1/stock-adjustments/{$wo['id']}/cancel")->assertOk();

        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $dmgLot = DamagedStockLot::query()->where('item_id', $fin['id'])->firstOrFail();
        $this->assertSame('3.000', DecimalMath::qty((string) $dmgLot->remaining_qty));
        $this->assertTrue(DecimalMath::isPositive((string) $dmgLot->unit_cost));
        $this->assertSame(0, Artisan::call('factories:reconcile'));
    }

    public function test_strict_rbac_operator_blocked_user_mgmt_repair_dry_run_and_security_check(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', ['name' => 'تاجر صلاحيات', 'type' => 'trader'])->assertStatus(201)->json('data');
        $exp = $this->withFactory1()->postJson('/api/v1/expenses', ['expense_date' => '2026-12-10', 'category' => 'other', 'description' => 'مرفق', 'amount' => '10.00'])->assertStatus(201)->json('data');

        Storage::fake('local');
        $att = $this->withFactory1()->post('/api/v1/attachments', [
            'attachable_type' => 'expense',
            'attachable_id' => $exp['id'],
            'file' => UploadedFile::fake()->image('r.png', 50, 50),
        ])->assertStatus(201)->json('data');

        // Owner creates operator via /auth/users
        $opUser = $this->withFactory1()->postJson('/api/v1/auth/users', [
            'name' => 'مشغل',
            'username' => 'op_loop2',
            'password' => 'StrongOperator99!',
            'role' => 'operator',
        ])->assertStatus(201)->json('data');
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $opToken = User::query()->findOrFail($opUser['id'])->createToken('op')->plainTextToken;

        // Operator blocked from discount payment, opening_balance change, delete attachment, audit logs, users list
        $this->withTokenAs($opToken)->postJson('/api/v1/payments', [
            'party_id' => $trader['id'],
            'kind' => 'discount',
            'method' => 'discount',
            'amount' => '10.00',
            'payment_date' => '2026-12-10',
        ])->assertStatus(422);
        $this->withTokenAs($opToken)->putJson("/api/v1/parties/{$trader['id']}", [
            'name' => 'تاجر صلاحيات',
            'opening_balance' => '500.00',
        ])->assertStatus(422);
        $this->withTokenAs($opToken)->deleteJson("/api/v1/attachments/{$att['id']}")->assertStatus(403);
        $this->withTokenAs($opToken)->getJson('/api/v1/audit-logs')->assertStatus(403);
        $this->withTokenAs($opToken)->getJson('/api/v1/auth/users')->assertStatus(403);

        // Cannot deactivate last active owner
        $this->withFactory1()->putJson('/api/v1/auth/users/1', ['is_active' => false])->assertStatus(422);

        // Invalid role fails closed (403)
        $badUser = User::query()->create(['name' => 'bad', 'username' => 'bad_role', 'password' => Hash::make('StrongPass123!'), 'role' => 'unknown', 'is_active' => true]);
        $badToken = $badUser->createToken('bad')->plainTextToken;
        $this->withTokenAs($badToken)->getJson('/api/v1/audit-logs')->assertStatus(403);

        // Security check flags weak default test password ('123456') without printing it
        $this->assertSame(1, Artisan::call('factories:check-security'));

        // Repair legacy return dry-run does NOT mutate DB
        $item = $this->withFactory1()->postJson('/api/v1/items', ['name' => 'قديم', 'type' => 'finished', 'unit' => 'piece'])->assertStatus(201)->json('data');
        $leg = ReturnDocument::query()->create([
            'return_number' => 'SRT-LEG-1',
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'return_date' => '2026-12-10',
            'total_amount' => '100.00',
            'refunded_amount' => '0.00',
            'status' => 'posted',
            'created_by' => 1,
        ]);
        $leg->items()->create([
            'item_id' => $item['id'],
            'quantity' => '10.000',
            'unit_price' => '10.00',
            'subtotal' => '100.00',
            'unit_cost' => '0.0000',
            'cogs_amount' => '0.00',
            'condition' => 'good',
        ]);
        $this->assertSame(0, Artisan::call('returns:repair-legacy-cogs', [
            '--factory' => 'factory_1',
            '--return-number' => 'SRT-LEG-1',
            '--unit-cost' => '12.6667',
        ]));
        $this->assertSame('0.00', (string) $leg->items()->firstOrFail()->cogs_amount);
    }

    private function withFactory1(): self
    {
        return $this->withTokenAs($this->token1);
    }

    private function withTokenAs(string $token): self
    {
        return $this->flushHeaders()->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$token}",
        ]);
    }
}
