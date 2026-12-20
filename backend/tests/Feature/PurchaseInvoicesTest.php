<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Catalog\Models\Item;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Inventory\Models\StockLot;
use App\Modules\Inventory\Models\StockMovement;
use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Models\PartyLedgerEntry;
use App\Modules\Payments\Models\Payment;
use App\Modules\Purchases\Services\PurchaseDiscountAllocator;
use App\Support\Math\DecimalMath;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use Tests\TestCase;

final class PurchaseInvoicesTest extends TestCase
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

    public function test_auth_and_factory_header_required(): void
    {
        $this->flushHeaders()
            ->withHeader('X-Factory', 'factory_1')
            ->getJson('/api/v1/purchase-invoices')
            ->assertStatus(401);

        $this->flushHeaders()
            ->withHeader('Authorization', "Bearer {$this->token1}")
            ->getJson('/api/v1/purchase-invoices')
            ->assertStatus(422);
    }

    public function test_real_supplier_invoice_flow_rounding_lots_last_price_history_lock_and_cancel(): void
    {
        $supplier = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'شركة إيمان وشيرين',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
            'opening_balance' => '91430.00',
        ])->assertStatus(201)->json('data');

        $fabric = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'فاسيه مكس',
            'type' => 'fabric',
            'unit' => 'kg',
            'default_cost_price' => '120.00',
        ])->assertStatus(201)->json('data');

        // Exact photo invoice: 24 rolls, gross 418.600, tare 13.200 -> net 405.400 @ 122.00, rounded subtotal 49450.00
        $invoice = $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier['id'],
            'supplier_invoice_ref' => '0000092',
            'invoice_date' => '2026-12-20',
            'paid_amount' => '10000.00',
            'payment_method' => 'instapay',
            'items' => [
                [
                    'item_id' => $fabric['id'],
                    'rolls_count' => 24,
                    'gross_quantity' => '418.600',
                    'tare_weight' => '13.200',
                    'unit_price' => '122.00',
                    'subtotal' => '49450.00',
                ],
            ],
        ])->assertStatus(201)
            ->assertJsonPath('data.invoice_number', 'PINV-000001')
            ->assertJsonPath('data.previous_balance_snapshot', '91430.00')
            ->assertJsonPath('data.subtotal', '49450.00')
            ->assertJsonPath('data.total_amount', '49450.00')
            ->assertJsonPath('data.paid_amount', '10000.00')
            ->assertJsonPath('data.remaining_amount', '39450.00')
            ->assertJsonPath('data.total_with_previous', '130880.00')
            ->assertJsonPath('data.items.0.quantity', '405.400')
            ->json('data');

        $this->withFactory1()->getJson("/api/v1/items/{$fabric['id']}")
            ->assertOk()
            ->assertJsonPath('data.current_stock', '405.400')
            ->assertJsonPath('data.stock_lots.0.supplier_name', 'شركة إيمان وشيرين')
            ->assertJsonPath('data.stock_lots.0.rolls_count', 24)
            ->assertJsonPath('data.stock_lots.0.remaining_qty', '405.400')
            ->assertJsonPath('data.stock_lots.0.unit_cost', '121.9783');

        $this->withFactory1()->getJson("/api/v1/parties/{$supplier['id']}/last-price?item_id={$fabric['id']}")
            ->assertOk()
            ->assertJsonPath('data.unit_price', '122.00')
            ->assertJsonPath('data.source', 'last_purchase_invoice');

        $this->withFactory1()->getJson("/api/v1/parties/{$supplier['id']}")
            ->assertOk()
            ->assertJsonPath('data.current_balance', '130880.00');

        // Cross-factory isolation
        $this->withFactory2()->getJson("/api/v1/purchase-invoices/{$invoice['id']}")->assertStatus(404);
        $this->withFactory2()->postJson("/api/v1/purchase-invoices/{$invoice['id']}/cancel")->assertStatus(404);

        // Cancel invoice reverses stock, lot, ledger, and linked payment
        $this->withFactory1()->postJson("/api/v1/purchase-invoices/{$invoice['id']}/cancel")
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled');

        // Double cancel rejected
        $this->withFactory1()->postJson("/api/v1/purchase-invoices/{$invoice['id']}/cancel")
            ->assertStatus(422);

        // Last price reverts to default cost after cancellation
        $this->withFactory1()->getJson("/api/v1/parties/{$supplier['id']}/last-price?item_id={$fabric['id']}")
            ->assertOk()
            ->assertJsonPath('data.unit_price', '120.00')
            ->assertJsonPath('data.source', 'item_default_cost_price');

        // Even though current_stock is now 0, changing unit or type MUST be blocked due to historical lot/purchase
        $this->withFactory1()->putJson("/api/v1/items/{$fabric['id']}", [
            'name' => 'فاسيه مكس',
            'type' => 'fabric',
            'unit' => 'dozen',
        ])->assertStatus(422);

        $this->withFactory1()->putJson("/api/v1/items/{$fabric['id']}", [
            'name' => 'فاسيه مكس',
            'type' => 'finished',
            'unit' => 'kg',
        ])->assertStatus(422);

        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');

        $this->assertSame('0.000', (string) Item::query()->findOrFail($fabric['id'])->current_stock);
        $this->assertSame('91430.00', (string) Party::query()->findOrFail($supplier['id'])->current_balance);
        $this->assertSame('0.000', (string) StockLot::query()->firstOrFail()->remaining_qty);
        $this->assertSame('cancelled', Payment::query()->firstOrFail()->status);
        $this->assertSame(2, StockMovement::query()->count());
        $this->assertSame(5, PartyLedgerEntry::query()->where('party_id', $supplier['id'])->count());
    }

    public function test_cumulative_discount_allocator_never_drifts_or_goes_negative(): void
    {
        $allocator = new PurchaseDiscountAllocator;

        // 7 lines totaling 60.01 with 0.03 discount -> target 59.98
        $lines7 = ['10.00', '10.00', '10.00', '10.00', '10.00', '10.00', '0.01'];
        $allocated7 = $allocator->allocateNetLineCosts($lines7, '60.01', '0.03');
        $this->assertSame('59.98', DecimalMath::sumMoney($allocated7));
        foreach ($allocated7 as $idx => $cost) {
            $this->assertTrue(DecimalMath::gte($cost, '0.00'));
            $this->assertTrue(DecimalMath::lte($cost, $lines7[$idx]));
        }

        // 4 lines totaling 30.01 with 0.02 discount -> target 29.99
        $lines4 = ['10.00', '10.00', '10.00', '0.01'];
        $allocated4 = $allocator->allocateNetLineCosts($lines4, '30.01', '0.02');
        $this->assertSame('29.99', DecimalMath::sumMoney($allocated4));
        foreach ($allocated4 as $idx => $cost) {
            $this->assertTrue(DecimalMath::gte($cost, '0.00'));
            $this->assertTrue(DecimalMath::lte($cost, $lines4[$idx]));
        }
    }

    public function test_discount_allocation_summary_filters_and_validation_guards(): void
    {
        $supplier1 = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'مورد خيوط',
            'type' => 'supplier',
            'supplier_category' => 'supplies',
        ])->assertStatus(201)->json('data');

        $supplier2 = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'مورد أكياس',
            'type' => 'supplier',
            'supplier_category' => 'supplies',
        ])->assertStatus(201)->json('data');

        $trader = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'تاجر',
            'type' => 'trader',
        ])->assertStatus(201)->json('data');

        $thread = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'خيط أبيض',
            'type' => 'supply',
            'unit' => 'cone',
        ])->assertStatus(201)->json('data');

        $bag = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'كيس وسط',
            'type' => 'supply',
            'unit' => 'piece',
        ])->assertStatus(201)->json('data');

        $finished = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بيجامة',
            'type' => 'finished',
            'unit' => 'dozen',
        ])->assertStatus(201)->json('data');

        // Reject JSON float, trader, finished item, tare >= gross, discount > subtotal, total = 0, paid > total
        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier1['id'],
            'invoice_date' => '2026-12-20',
            'items' => [['item_id' => $thread['id'], 'gross_quantity' => 10.5, 'unit_price' => '25.00']],
        ])->assertStatus(422);

        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-20',
            'items' => [['item_id' => $thread['id'], 'gross_quantity' => '10.000', 'unit_price' => '25.00']],
        ])->assertStatus(422);

        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier1['id'],
            'invoice_date' => '2026-12-20',
            'items' => [['item_id' => $finished['id'], 'gross_quantity' => '10.000', 'unit_price' => '1000.00']],
        ])->assertStatus(422);

        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier1['id'],
            'invoice_date' => '2026-12-20',
            'items' => [['item_id' => $thread['id'], 'gross_quantity' => '10.000', 'tare_weight' => '10.000', 'unit_price' => '25.00']],
        ])->assertStatus(422);

        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier1['id'],
            'invoice_date' => '2026-12-20',
            'discount' => '500.00',
            'items' => [['item_id' => $thread['id'], 'gross_quantity' => '10.000', 'unit_price' => '25.00']],
        ])->assertStatus(422);

        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier1['id'],
            'invoice_date' => '2026-12-20',
            'discount' => '250.00',
            'items' => [['item_id' => $thread['id'], 'gross_quantity' => '10.000', 'unit_price' => '25.00']],
        ])->assertStatus(422);

        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier1['id'],
            'invoice_date' => '2026-12-20',
            'paid_amount' => '300.00',
            'items' => [['item_id' => $thread['id'], 'gross_quantity' => '10.000', 'unit_price' => '25.00']],
        ])->assertStatus(422);

        // paid_amount = 0 creates no Payment row
        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier1['id'],
            'invoice_date' => '2026-12-20',
            'discount' => '10.00',
            'paid_amount' => '0.00',
            'items' => [
                ['item_id' => $thread['id'], 'gross_quantity' => '100.000', 'unit_price' => '1.00'],
                ['item_id' => $bag['id'], 'gross_quantity' => '200.000', 'unit_price' => '1.00'],
            ],
        ])->assertStatus(201)
            ->assertJsonPath('data.total_amount', '290.00');

        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier2['id'],
            'invoice_date' => '2026-12-22',
            'items' => [['item_id' => $bag['id'], 'gross_quantity' => '50.000', 'unit_price' => '2.00']],
        ])->assertStatus(201);

        // Summary respects party_id, search, and LIKE escaping
        $this->withFactory1()->getJson("/api/v1/purchase-invoices?party_id={$supplier1['id']}")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('summary.total_posted_amount', '290.00');

        $this->withFactory1()->getJson('/api/v1/purchase-invoices?search=%')
            ->assertOk()
            ->assertJsonCount(0, 'data')
            ->assertJsonPath('summary.total_posted_amount', '0.00');

        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $this->assertSame(0, Payment::query()->count());

        // Inactive supplier & inactive item rejected
        $this->withFactory1()->putJson("/api/v1/parties/{$supplier2['id']}", [
            'name' => 'مورد أكياس',
            'is_active' => false,
        ])->assertOk();

        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier2['id'],
            'invoice_date' => '2026-12-22',
            'items' => [['item_id' => $bag['id'], 'gross_quantity' => '10.000', 'unit_price' => '2.00']],
        ])->assertStatus(422);
    }

    public function test_fifo_cancel_block_restore_guards_and_multiline_same_item(): void
    {
        $supplier = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'مورد قماش',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
        ])->assertStatus(201)->json('data');

        $fabric = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'ميلتون',
            'type' => 'fabric',
            'unit' => 'kg',
        ])->assertStatus(201)->json('data');

        $other = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'سنجل',
            'type' => 'fabric',
            'unit' => 'kg',
        ])->assertStatus(201)->json('data');

        $inv1 = $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier['id'],
            'invoice_date' => '2026-12-01',
            'items' => [
                ['item_id' => $fabric['id'], 'gross_quantity' => '60.000', 'unit_price' => '100.00'],
                ['item_id' => $fabric['id'], 'gross_quantity' => '40.000', 'unit_price' => '100.00'],
            ],
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier['id'],
            'invoice_date' => '2026-12-10',
            'items' => [['item_id' => $fabric['id'], 'gross_quantity' => '100.000', 'unit_price' => '150.00']],
        ])->assertStatus(201)->json('data');

        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $issuer = $this->app->make(StockLotIssuerInterface::class);

        // FIFO consumes 60 + 40 @ 100 + 20 @ 150 = 13000.00
        $issued = $issuer->issueFromLots(
            itemId: (int) $fabric['id'],
            quantity: '120.000',
            allocatableType: 'test_issue',
            allocatableId: 1,
            referenceType: 'test_issue',
            referenceId: 1,
            createdBy: 1,
        );
        $this->assertSame('13000.00', $issued['total_cost']);
        $this->assertSame('80.000', (string) Item::query()->findOrFail($fabric['id'])->current_stock);

        // Cancelling invoice 1 blocked
        $this->withFactory1()->postJson("/api/v1/purchase-invoices/{$inv1['id']}/cancel")->assertStatus(422);

        // Wrong preferred lot rejected
        try {
            $issuer->issueFromLots((int) $fabric['id'], '1.000', 'bad', 1, 'bad', 1, 1, 999999);
            $this->fail('Expected ValidationException for invalid preferred lot');
        } catch (ValidationException) {
            $this->assertTrue(true);
        }

        // Restoring with wrong itemId rejected
        try {
            $issuer->restoreAllocatedLots((int) $other['id'], 'test_issue', 1, 'bad', 1, 1);
            $this->fail('Expected InvalidArgumentException on mismatched itemId');
        } catch (InvalidArgumentException) {
            $this->assertTrue(true);
        }

        // Restore once succeeds
        $issuer->restoreAllocatedLots((int) $fabric['id'], 'test_issue', 1, 'test_issue_cancel', 1, 1);
        $this->assertSame('200.000', (string) Item::query()->findOrFail($fabric['id'])->current_stock);

        // Double restore blocked by initial_qty ceiling guard
        try {
            $issuer->restoreAllocatedLots((int) $fabric['id'], 'test_issue', 1, 'test_issue_cancel', 2, 1);
            $this->fail('Expected InvalidArgumentException on double restore');
        } catch (InvalidArgumentException) {
            $this->assertTrue(true);
        }

        // Now cancelling multi-line same-item invoice 1 succeeds cleanly
        $this->withFactory1()->postJson("/api/v1/purchase-invoices/{$inv1['id']}/cancel")
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled');
        $this->assertSame('100.000', (string) Item::query()->findOrFail($fabric['id'])->current_stock);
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
