<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Catalog\Models\Item;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Inventory\Contracts\StockBucketServiceInterface;
use App\Modules\Inventory\Services\DamagedLotLedgerService;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Models\Payment;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

final class SalesInvoicesTest extends TestCase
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

    public function test_real_trader_sales_invoice_fractional_dozen_cogs_last_price_and_cancel(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'الحاج شعبان ومحمود',
            'type' => 'trader',
            'opening_balance' => '5000.00',
        ])->assertStatus(201)->json('data');

        $pajama = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بيجامة زرار',
            'type' => 'finished',
            'unit' => 'dozen',
            'default_cost_price' => '1000.00',
            'default_sale_price' => '1650.00',
        ])->assertStatus(201)->json('data');

        // Seed 10 dozen @ 1000.00 cost via opening stock
        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $pajama['id'],
            'adjustment_type' => 'opening_stock',
            'quantity' => '10.000',
            'unit_cost' => '1000.00',
            'adjustment_date' => '2026-12-01',
        ])->assertStatus(201);

        // Real invoice photo: 7 1/2 dozen @ 1710 = 12825.00, 1 package, 5000 paid cash
        $invoice = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-10',
            'packages_count' => 1,
            'paid_amount' => '5000.00',
            'payment_method' => 'cash',
            'items' => [
                [
                    'item_id' => $pajama['id'],
                    'stock_bucket' => 'normal',
                    'quantity' => '7.500',
                    'unit_price' => '1710.00',
                ],
            ],
        ])->assertStatus(201)
            ->assertJsonPath('data.invoice_number', '000001')
            ->assertJsonPath('data.packages_count', 1)
            ->assertJsonPath('data.subtotal', '12825.00')
            ->assertJsonPath('data.total_amount', '12825.00')
            ->assertJsonPath('data.paid_amount', '5000.00')
            ->assertJsonPath('data.remaining_amount', '7825.00')
            ->assertJsonPath('data.previous_balance_snapshot', '5000.00')
            ->assertJsonPath('data.total_with_previous', '12825.00')
            ->assertJsonPath('data.total_cogs', '7500.00')
            ->json('data');

        // Last price for trader reflects 1710.00
        $this->withFactory1()->getJson("/api/v1/parties/{$trader['id']}/last-price?item_id={$pajama['id']}")
            ->assertOk()
            ->assertJsonPath('data.unit_price', '1710.00')
            ->assertJsonPath('data.source', 'last_sales_invoice');

        // Cross-factory isolation
        $this->withFactory2()->getJson("/api/v1/sales-invoices/{$invoice['id']}")->assertStatus(404);
        $this->withFactory2()->postJson("/api/v1/sales-invoices/{$invoice['id']}/cancel")->assertStatus(404);

        // Cancel invoice restores 7.500 dozen, reverts balance to 5000.00, cancels payment
        $this->withFactory1()->postJson("/api/v1/sales-invoices/{$invoice['id']}/cancel")
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled');

        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $this->assertSame('10.000', (string) Item::query()->findOrFail($pajama['id'])->current_stock);
        $this->assertSame('5000.00', (string) Party::query()->findOrFail($trader['id'])->current_balance);
        $this->assertSame('cancelled', Payment::query()->firstOrFail()->status);
    }

    public function test_sales_guards_and_damaged_bucket_sale(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'تاجر جملة',
            'type' => 'trader',
        ])->assertStatus(201)->json('data');

        $supplier = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'مورد',
            'type' => 'supplier',
        ])->assertStatus(201)->json('data');

        $fabric = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'قماش',
            'type' => 'fabric',
            'unit' => 'kg',
        ])->assertStatus(201)->json('data');

        $pajama = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بيجامة',
            'type' => 'finished',
            'unit' => 'dozen',
        ])->assertStatus(201)->json('data');

        // Reject float, supplier as trader, fabric item, insufficient stock
        $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-20',
            'items' => [['item_id' => $pajama['id'], 'quantity' => 1.5, 'unit_price' => '1000.00']],
        ])->assertStatus(422);

        $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $supplier['id'],
            'invoice_date' => '2026-12-20',
            'items' => [['item_id' => $pajama['id'], 'quantity' => '1.000', 'unit_price' => '1000.00']],
        ])->assertStatus(422);

        $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-20',
            'items' => [['item_id' => $fabric['id'], 'quantity' => '1.000', 'unit_price' => '100.00']],
        ])->assertStatus(422);

        $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-20',
            'items' => [['item_id' => $pajama['id'], 'quantity' => '1.000', 'unit_price' => '1000.00']],
        ])->assertStatus(422);

        // Damaged stock sale & reversal
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $this->app->make(StockBucketServiceInterface::class)
            ->receiveDamaged((int) $pajama['id'], '3.000', '500.00', 'test', 1, 1);
        $this->app->make(DamagedLotLedgerService::class)
            ->receiveLot((int) $pajama['id'], 'test', 1, '3.000', '500.00', '2026-12-19');

        $damagedSale = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-20',
            'items' => [
                [
                    'item_id' => $pajama['id'],
                    'stock_bucket' => 'damaged',
                    'quantity' => '2.000',
                    'unit_price' => '800.00',
                ],
            ],
        ])->assertStatus(201)
            ->assertJsonPath('data.total_amount', '1600.00')
            ->assertJsonPath('data.total_cogs', '0.00')
            ->json('data');

        $this->assertSame('1.000', (string) Item::query()->findOrFail($pajama['id'])->damaged_stock);

        $this->withFactory1()->postJson("/api/v1/sales-invoices/{$damagedSale['id']}/cancel")->assertOk();
        $this->assertSame('3.000', (string) Item::query()->findOrFail($pajama['id'])->damaged_stock);
    }

    public function test_sales_total_pieces_eliminates_repeating_fraction_rounding_error(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'تاجر القطع',
            'type' => 'trader',
        ])->assertStatus(201)->json('data');

        $pajama = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'عبايات متقفلة',
            'type' => 'finished',
            'unit' => 'dozen',
            'default_cost_price' => '1000.00',
            'default_sale_price' => '1710.00',
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $pajama['id'],
            'adjustment_type' => 'opening_stock',
            'quantity' => '5.000',
            'unit_cost' => '1000.00',
            'adjustment_date' => '2026-12-01',
        ])->assertStatus(201);

        // 1 dozen + 11 pieces = 23 pieces @ 1710.00/dozen => EXACTLY 3277.50 (NOT 1.917 * 1710 = 3278.07)
        $invoice = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-10',
            'items' => [[
                'item_id' => $pajama['id'],
                'quantity' => '1.917',
                'total_pieces' => 23,
                'unit_price' => '1710.00',
            ]],
        ])->assertStatus(201)
            ->assertJsonPath('data.subtotal', '3277.50')
            ->assertJsonPath('data.total_amount', '3277.50')
            ->assertJsonPath('data.items.0.quantity', '1.917')
            ->assertJsonPath('data.items.0.subtotal', '3277.50')
            ->json('data');

        $this->assertSame('3277.50', $invoice['total_amount']);

        // Piece-stored finished item sold by dozen: 23 exact pieces @ 1710/dozen => 3277.50 EXACT & stock = 23.000 pcs
        $pieceModel = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'عباية بالقطعة',
            'type' => 'finished',
            'unit' => 'piece',
            'default_cost_price' => '80.00',
            'default_sale_price' => '142.50',
        ])->assertStatus(201)
            ->assertJsonPath('data.unit', 'piece')
            ->assertJsonPath('data.pieces_per_unit', 1)
            ->json('data');

        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $pieceModel['id'],
            'adjustment_type' => 'opening_stock',
            'quantity' => '50.000',
            'unit_cost' => '80.00',
            'adjustment_date' => '2026-12-01',
        ])->assertStatus(201);

        $pieceSale = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-11',
            'items' => [[
                'item_id' => $pieceModel['id'],
                'quantity' => '23',
                'total_pieces' => 23,
                'price_mode' => 'dozen',
                'unit_price' => '1710.00',
            ]],
        ])->assertStatus(201)
            ->assertJsonPath('data.subtotal', '3277.50')
            ->assertJsonPath('data.items.0.quantity', '23.000')
            ->assertJsonPath('data.items.0.unit_price', '142.50')
            ->assertJsonPath('data.items.0.subtotal', '3277.50')
            ->json('data');

        $this->assertSame('3277.50', $pieceSale['total_amount']);
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $this->assertSame('27.000', (string) Item::query()->findOrFail($pieceModel['id'])->current_stock);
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
