<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Catalog\Models\Item;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Payments\Models\Payment;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

final class Branch6FinancialFlowTest extends TestCase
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

    public function test_pending_cheque_discount_ledger_returns_expenses_and_analytics(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'الحاج السيد',
            'type' => 'trader',
            'opening_balance' => '10000.00',
        ])->assertStatus(201)->json('data');

        $supplier = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'مورد قماش',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
        ])->assertStatus(201)->json('data');

        $pajama = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بيجامة زرار',
            'type' => 'finished',
            'unit' => 'dozen',
            'min_stock' => '5.000',
            'default_cost_price' => '1000.00',
            'default_sale_price' => '1500.00',
        ])->assertStatus(201)->json('data');

        $fabric = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'فاسيه مكس',
            'type' => 'fabric',
            'unit' => 'kg',
            'default_cost_price' => '100.00',
        ])->assertStatus(201)->json('data');

        // Purchase 50 kg fabric @ 100 = 5000.00
        $purInv = $this->withFactory1()->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplier['id'],
            'invoice_date' => '2026-12-05',
            'items' => [['item_id' => $fabric['id'], 'gross_quantity' => '50.000', 'unit_price' => '100.00']],
        ])->assertStatus(201)->json('data');

        // Purchase return 10 kg @ 100 = 1000.00 linked to purchase invoice -> net purchases = 4000.00
        $purRet = $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'purchase_return',
            'party_id' => $supplier['id'],
            'original_invoice_id' => $purInv['id'],
            'return_date' => '2026-12-06',
            'items' => [['item_id' => $fabric['id'], 'quantity' => '10.000', 'unit_price' => '100.00']],
        ])->assertStatus(201)->json('data');

        // Seed 6 dozen finished @ 1000.00 cost
        $this->withFactory1()->postJson('/api/v1/stock-adjustments', [
            'item_id' => $pajama['id'],
            'adjustment_type' => 'opening_stock',
            'quantity' => '6.000',
            'unit_cost' => '1000.00',
            'adjustment_date' => '2026-12-01',
        ])->assertStatus(201);

        // Sell 4 dozen @ 1500 = 6000.00 (COGS = 4000.00, paid 2000.00) -> trader balance = 10000 + 6000 - 2000 = 14000.00
        $saleInv = $this->withFactory1()->postJson('/api/v1/sales-invoices', [
            'party_id' => $trader['id'],
            'invoice_date' => '2026-12-10',
            'paid_amount' => '2000.00',
            'payment_method' => 'cash',
            'items' => [['item_id' => $pajama['id'], 'quantity' => '4.000', 'unit_price' => '1500.00']],
        ])->assertStatus(201)->json('data');

        // Block cancelling payment linked to sales_invoice directly
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        $linkedPayment = Payment::query()->where('reference_type', 'sales_invoice')->firstOrFail();
        $this->withFactory1()->postJson("/api/v1/payments/{$linkedPayment->id}/cancel")->assertStatus(422);

        // Post-dated cheque 3000.00 -> MUST NOT change trader balance (still 14000.00)
        $cheque = $this->withFactory1()->postJson('/api/v1/payments', [
            'party_id' => $trader['id'],
            'method' => 'cheque',
            'amount' => '3000.00',
            'cheque_number' => 'CHQ-101',
            'due_date' => '2026-12-28',
            'payment_date' => '2026-12-11',
        ])->assertStatus(201)
            ->assertJsonPath('data.status', 'pending')
            ->json('data');

        $this->assertSame('14000.00', (string) Party::query()->findOrFail($trader['id'])->current_balance);

        // Bounce a second cheque -> balance still unchanged
        $cheque2 = $this->withFactory1()->postJson('/api/v1/payments', [
            'party_id' => $trader['id'],
            'method' => 'cheque',
            'amount' => '1000.00',
            'due_date' => '2026-12-29',
            'payment_date' => '2026-12-11',
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->postJson("/api/v1/payments/{$cheque2['id']}/bounce")
            ->assertOk()->assertJsonPath('data.status', 'bounced');
        $this->assertSame('14000.00', (string) Party::query()->findOrFail($trader['id'])->current_balance);

        // Settlement discount 450.00 (like photo: خصم شتوي) -> balance = 13550.00
        $this->withFactory1()->postJson('/api/v1/payments', [
            'party_id' => $trader['id'],
            'kind' => 'discount',
            'method' => 'discount',
            'amount' => '450.00',
            'payment_date' => '2026-12-12',
            'notes' => 'خصم شتوي',
        ])->assertStatus(201);

        $this->assertSame('13550.00', (string) Party::query()->findOrFail($trader['id'])->current_balance);

        // Clear first cheque -> balance = 10550.00
        $this->withFactory1()->postJson("/api/v1/payments/{$cheque['id']}/clear")
            ->assertOk()->assertJsonPath('data.status', 'cleared');
        $this->assertSame('10550.00', (string) Party::query()->findOrFail($trader['id'])->current_balance);

        // Sales return: 1 good @ 1500 + 1 damaged @ 1500 = 3000.00 linked to original sale, refund 500 cash -> net balance impact -2500 => 8050.00
        $salesRet = $this->withFactory1()->postJson('/api/v1/returns', [
            'type' => 'sales_return',
            'party_id' => $trader['id'],
            'original_invoice_id' => $saleInv['id'],
            'return_date' => '2026-12-15',
            'refunded_amount' => '500.00',
            'items' => [
                ['item_id' => $pajama['id'], 'quantity' => '1.000', 'unit_price' => '1500.00', 'condition' => 'good'],
                ['item_id' => $pajama['id'], 'quantity' => '1.000', 'unit_price' => '1500.00', 'condition' => 'damaged'],
            ],
        ])->assertStatus(201)->json('data');

        $this->assertSame('8050.00', (string) Party::query()->findOrFail($trader['id'])->current_balance);
        $this->assertSame('3.000', (string) Item::query()->findOrFail($pajama['id'])->current_stock);
        $this->assertSame('1.000', (string) Item::query()->findOrFail($pajama['id'])->damaged_stock);

        // Expense 700.00
        $this->withFactory1()->postJson('/api/v1/expenses', [
            'expense_date' => '2026-12-16',
            'category' => 'electricity',
            'description' => 'فاتورة كهرباء المصنع',
            'amount' => '700.00',
        ])->assertStatus(201);

        // Analytics summary for Dec 2026 (exact IFRS/GAAP accounting with COGS reversal & discounts)
        // gross_sales=6000, sales_returns=3000, sales_discounts=450 => net_sales=2550.00
        // gross_purchases=5000, purchase_returns=1000 => net_purchases=4000.00
        // sales_cogs=4000, good_return_cogs=1000 => net_cogs=3000.00
        // gross_profit = 2550 - 3000 = -450.00
        // expenses=700 => net_profit = -450 - 700 = -1150.00
        // receivables=8050.00, payables=4000.00, low_stock_items has pajama (3 <= 5)
        $this->withFactory1()->getJson('/api/v1/analytics/summary?from=2026-12-01&to=2026-12-31')
            ->assertOk()
            ->assertJsonPath('data.net_sales', '2550.00')
            ->assertJsonPath('data.sales_discounts', '450.00')
            ->assertJsonPath('data.net_purchases', '4000.00')
            ->assertJsonPath('data.expenses', '700.00')
            ->assertJsonPath('data.cogs', '3000.00')
            ->assertJsonPath('data.good_return_cogs', '1000.00')
            ->assertJsonPath('data.gross_profit', '-450.00')
            ->assertJsonPath('data.net_profit', '-1150.00')
            ->assertJsonPath('data.receivables', '8050.00')
            ->assertJsonPath('data.payables', '4000.00')
            ->assertJsonCount(1, 'data.low_stock_items')
            ->assertJsonPath('data.top_debtors.0.name', 'الحاج السيد')
            ->assertJsonPath('data.top_debtors.0.current_balance', '8050.00')
            ->assertJsonPath('data.top_creditors.0.name', 'مورد قماش')
            ->assertJsonPath('data.top_creditors.0.current_balance', '4000.00');

        // Ledger statement endpoint (newest-first, running balance matches chronological total)
        $ledgerResponse = $this->withFactory1()->getJson("/api/v1/parties/{$trader['id']}/ledger?from=2026-12-10&to=2026-12-31")
            ->assertOk()
            ->assertJsonPath('data.closing_balance', '8050.00');

        $ledgerEntries = $ledgerResponse->json('data.entries');
        $this->assertNotEmpty($ledgerEntries);
        $this->assertSame('8050.00', $ledgerEntries[0]['balance_after']);

        $salesLedgerRow = collect($ledgerEntries)->firstWhere('reference_type', 'sales_invoice');
        $this->assertNotNull($salesLedgerRow);
        $this->assertNotEmpty($salesLedgerRow['reference_number']);
        $this->assertCount(1, $salesLedgerRow['lines']);
        $this->assertSame('بيجامة زرار', $salesLedgerRow['lines'][0]['item_name']);
        $this->assertSame('4.000', $salesLedgerRow['lines'][0]['quantity']);

        $returnLedgerRow = collect($ledgerEntries)->firstWhere('reference_type', 'return');
        $this->assertNotNull($returnLedgerRow);
        $this->assertCount(2, $returnLedgerRow['lines']);

        for ($i = 0; $i < count($ledgerEntries) - 1; $i++) {
            $curr = $ledgerEntries[$i];
            $next = $ledgerEntries[$i + 1];
            $this->assertTrue(
                $curr['transaction_date'] > $next['transaction_date']
                || ($curr['transaction_date'] === $next['transaction_date'] && $curr['id'] > $next['id']),
                'Ledger entries must be ordered newest-first.'
            );
        }

        // Cancel sales return reverses stock (normal & damaged), ledger, and refund payment -> back to 10550.00
        $this->withFactory1()->postJson("/api/v1/returns/{$salesRet['id']}/cancel")->assertOk();
        $this->assertSame('10550.00', (string) Party::query()->findOrFail($trader['id'])->current_balance);
        $this->assertSame('2.000', (string) Item::query()->findOrFail($pajama['id'])->current_stock);
        $this->assertSame('0.000', (string) Item::query()->findOrFail($pajama['id'])->damaged_stock);

        // Cancel purchase return restores fabric to 50 kg
        $this->withFactory1()->postJson("/api/v1/returns/{$purRet['id']}/cancel")->assertOk();
        $this->assertSame('50.000', (string) Item::query()->findOrFail($fabric['id'])->current_stock);
    }

    private function withFactory1(): self
    {
        return $this->flushHeaders()->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$this->token1}",
        ]);
    }
}
