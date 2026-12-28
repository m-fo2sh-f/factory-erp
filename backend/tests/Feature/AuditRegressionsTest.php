<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Parties\Models\Party;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

final class AuditRegressionsTest extends TestCase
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

    public function test_good_sales_return_reverses_cogs_and_prevents_double_hit(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'تاجر مرتجع كامل',
            'type' => 'trader',
        ])->assertStatus(201)->json('data');

        $item = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بيجامة قطعة',
            'type' => 'finished',
            'unit' => 'piece',
            'default_cost_price' => '100.00',
            'default_sale_price' => '150.00',
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $item['id'],
            'adjustment_type' => 'opening_stock',
            'quantity' => '100.000',
            'unit_cost' => '100.00',
            'adjustment_date' => '2026-12-01',
        ])->assertStatus(201);

        $sale = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-05',
            'items' => [['item_id' => $item['id'], 'quantity' => '100', 'price_mode' => 'piece', 'unit_price' => '150.00']],
        ])->assertStatus(201)->json('data');

        // Return all 100 pieces in good condition linked to original invoice
        $ret = $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'original_invoice_id' => $sale['id'],
            'return_date' => '2026-12-06',
            'items' => [['item_id' => $item['id'], 'quantity' => '100', 'unit_price' => '150.00', 'condition' => 'good']],
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-12-01&to=2026-12-31')
            ->assertOk()
            ->assertJsonPath('data.net_sales', '0.00')
            ->assertJsonPath('data.cogs', '0.00')
            ->assertJsonPath('data.good_return_cogs', '10000.00')
            ->assertJsonPath('data.gross_profit', '0.00')
            ->assertJsonPath('data.net_profit', '0.00');

        // Cannot cancel sales invoice while active return references it
        $this->withFactory1()->postJson("/api/v1/sales-invoices/{$sale['id']}/cancel")
            ->assertStatus(422);

        // After cancelling return, cancelling sales invoice works cleanly
        $this->withFactory1()->postJson("/api/v1/returns/{$ret['id']}/cancel")->assertOk();
        $this->withFactory1()->postJson("/api/v1/sales-invoices/{$sale['id']}/cancel")->assertOk();
        $this->assertSame('0.00', (string) Party::query()->findOrFail($trader['id'])->current_balance);
    }

    public function test_opening_balance_is_included_in_historical_date_filtered_ledger(): void
    {
        $supplier = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'مورد رصيد افتتاحي',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
            'opening_balance' => '50000.00',
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->postJson('/api/v1/payments', [
            'party_id' => $supplier['id'],
            'method' => 'cash',
            'amount' => '10000.00',
            'payment_date' => '2026-10-15',
        ])->assertStatus(201);

        // Historical range strictly BEFORE today MUST still include opening_balance (50,000 - 10,000 = 40,000)
        $this->withFactory1()->getJson("/api/v1/parties/{$supplier['id']}/ledger?from=2026-10-01&to=2026-10-31")
            ->assertOk()
            ->assertJsonPath('data.opening_balance', '50000.00')
            ->assertJsonPath('data.closing_balance', '40000.00');
    }

    public function test_piece_integer_enforcement_and_conflict_checks_and_return_type_guards(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'تاجر اختبار',
            'type' => 'trader',
        ])->assertStatus(201)->json('data');

        $pieceItem = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'عباية قطعة',
            'type' => 'finished',
            'unit' => 'piece',
            'default_cost_price' => '80.00',
            'default_sale_price' => '120.00',
        ])->assertStatus(201)->json('data');

        $fabric = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'قماش اختبار',
            'type' => 'fabric',
            'unit' => 'kg',
        ])->assertStatus(201)->json('data');

        // Reject fractional piece sale (1.5 pieces)
        $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-10',
            'items' => [['item_id' => $pieceItem['id'], 'quantity' => '1.5', 'price_mode' => 'piece', 'unit_price' => '120.00']],
        ])->assertStatus(422);

        // Reject conflicting quantity vs total_pieces
        $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-10',
            'items' => [[
                'item_id' => $pieceItem['id'],
                'quantity' => '10',
                'total_pieces' => 1,
                'price_mode' => 'dozen',
                'unit_price' => '1440.00',
            ]],
        ])->assertStatus(422);

        // Reject fractional piece production batch
        $this->withFactory1()->postJson('/api/v1/production-batches', [
            'finished_item_id' => $pieceItem['id'],
            'produced_quantity' => '2.5',
            'batch_date' => '2026-12-10',
            'materials' => [['item_id' => $fabric['id'], 'quantity_used' => '1.000']],
        ])->assertStatus(422);

        // Reject sales_return with raw fabric
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'return_date' => '2026-12-10',
            'items' => [['item_id' => $fabric['id'], 'quantity' => '2.000', 'unit_price' => '100.00']],
        ])->assertStatus(422);

        // Reject nonexistent original_invoice_id
        $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'original_invoice_id' => 999999,
            'return_date' => '2026-12-10',
            'items' => [['item_id' => $pieceItem['id'], 'quantity' => '1', 'unit_price' => '120.00']],
        ])->assertStatus(422);

        // Long payment note (200 chars) succeeds cleanly without VARCHAR(255) 500 crash
        $this->withFactory1()->postJson('/api/v1/payments', [
            'party_id' => $trader['id'],
            'method' => 'cash',
            'amount' => '100.00',
            'payment_date' => '2026-12-10',
            'notes' => str_repeat('م', 200),
        ])->assertStatus(201);

        // Invalid date order (from > to) rejected cleanly with 422
        $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-12-20&to=2026-12-01')->assertStatus(422);
        $this->withFactory1()->getJson('/api/v1/expenses?from=2026-12-20&to=2026-12-01')->assertStatus(422);
        $this->withFactory1()->getJson("/api/v1/parties/{$trader['id']}/ledger?from=2026-12-20&to=2026-12-01")->assertStatus(422);
    }

    public function test_stock_adjustment_cancel_reverses_opening_and_shortage(): void
    {
        $item = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'خيط اختبار',
            'type' => 'supply',
            'unit' => 'cone',
            'default_cost_price' => '25.00',
        ])->assertStatus(201)->json('data');

        $opening = $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $item['id'],
            'adjustment_type' => 'opening_stock',
            'quantity' => '20.000',
            'unit_cost' => '25.00',
            'adjustment_date' => '2026-12-01',
        ])->assertStatus(201)->json('data');

        $shortage = $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $item['id'],
            'adjustment_type' => 'count_correction',
            'quantity' => '12.000',
            'adjustment_date' => '2026-12-05',
        ])->assertStatus(201)->json('data');

        // Cannot cancel opening while shortage consumed part of it
        $this->withFactory1()->postJson("/api/v1/stock-adjustments/{$opening['id']}/cancel")
            ->assertStatus(422);

        // Cancel shortage restores 20 cones
        $this->withFactory1()->postJson("/api/v1/stock-adjustments/{$shortage['id']}/cancel")
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled');

        // Cannot cancel twice
        $this->withFactory1()->postJson("/api/v1/stock-adjustments/{$shortage['id']}/cancel")
            ->assertStatus(422);

        // Now cancel opening restores 0 cones
        $this->withFactory1()->postJson("/api/v1/stock-adjustments/{$opening['id']}/cancel")
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled');

        $this->withFactory1()->getJson("/api/v1/items/{$item['id']}")
            ->assertOk()
            ->assertJsonPath('data.current_stock', '0.000');
    }

    public function test_deferred_cheque_inside_sales_and_purchase_invoices(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'تاجر شيك آجل',
            'type' => 'trader',
        ])->assertStatus(201)->json('data');

        $supplier = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'مورد شيك آجل',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
        ])->assertStatus(201)->json('data');

        $fabric = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'قماش شيك',
            'type' => 'fabric',
            'unit' => 'kg',
        ])->assertStatus(201)->json('data');

        $pajama = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بيجامة شيك',
            'type' => 'finished',
            'unit' => 'piece',
            'default_cost_price' => '100.00',
            'default_sale_price' => '150.00',
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $pajama['id'],
            'adjustment_type' => 'opening_stock',
            'quantity' => '10.000',
            'unit_cost' => '100.00',
            'adjustment_date' => '2026-12-01',
        ])->assertStatus(201);

        // Purchase 20kg @ 100 = 2000; paid 500 cash; deferred cheque 1000 due later
        // Balance MUST be 2000 - 500 = 1500 (cheque stays pending!)
        $pur = $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier['id'],
            'invoice_date' => '2026-12-05',
            'paid_amount' => '500.00',
            'payment_method' => 'cash',
            'cheque_amount' => '1000.00',
            'cheque_number' => 'SUP-CHQ-99',
            'cheque_due_date' => '2027-01-05',
            'items' => [['item_id' => $fabric['id'], 'gross_quantity' => '20.000', 'unit_price' => '100.00']],
        ])->assertStatus(201)->json('data');

        $this->assertSame('1500.00', (string) Party::query()->findOrFail($supplier['id'])->current_balance);

        // Reject cheque without due_date or paid + cheque > total
        $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-06',
            'paid_amount' => '500.00',
            'cheque_amount' => '1100.00',
            'cheque_due_date' => '2027-01-10',
            'items' => [['item_id' => $pajama['id'], 'quantity' => '10', 'price_mode' => 'piece', 'unit_price' => '150.00']],
        ])->assertStatus(422);

        // Sell 10 pieces @ 150 = 1500; paid 300 cash; cheque 700 -> balance = 1200 (cheque pending!)
        $sale = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-06',
            'paid_amount' => '300.00',
            'payment_method' => 'cash',
            'cheque_amount' => '700.00',
            'cheque_number' => 'TRD-CHQ-11',
            'cheque_due_date' => '2027-01-15',
            'items' => [['item_id' => $pajama['id'], 'quantity' => '10', 'price_mode' => 'piece', 'unit_price' => '150.00']],
        ])->assertStatus(201)->json('data');

        $this->assertSame('1200.00', (string) Party::query()->findOrFail($trader['id'])->current_balance);

        // Verify pending cheques appear in analytics summary
        $pending = $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-12-01&to=2026-12-31')
            ->assertOk()
            ->json('data.pending_cheques');
        $this->assertCount(2, $pending);

        // Cancelling purchase invoice auto-cancels its pending cheque without touching ledger balance (0.00)
        $this->withFactory1()->postJson("/api/v1/purchase-invoices/{$pur['id']}/cancel")->assertOk();
        $this->assertSame('0.00', (string) Party::query()->findOrFail($supplier['id'])->current_balance);

        // Only trader cheque remains pending
        $pendingAfter = $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-12-01&to=2026-12-31')
            ->assertOk()
            ->json('data.pending_cheques');
        $this->assertCount(1, $pendingAfter);
        $this->assertSame('TRD-CHQ-11', $pendingAfter[0]['cheque_number']);

        // Clearing trader cheque drops trader balance from 1200.00 to 500.00
        $this->withFactory1()->postJson("/api/v1/payments/{$pendingAfter[0]['id']}/clear")->assertOk();
        $this->assertSame('500.00', (string) Party::query()->findOrFail($trader['id'])->current_balance);

        // Cancelling sales invoice reverses invoice + cash payment + cleared cheque -> 0.00
        $this->withFactory1()->postJson("/api/v1/sales-invoices/{$sale['id']}/cancel")->assertOk();
        $this->assertSame('0.00', (string) Party::query()->findOrFail($trader['id'])->current_balance);
    }

    private function withFactory1(): self
    {
        return $this->flushHeaders()->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$this->token1}",
        ]);
    }
}
