<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Catalog\Models\Item;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

final class AnalyticsLockAndPreviousBalanceTest extends TestCase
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

    public function test_analytics_is_locked_server_side_per_factory_and_invalidated_by_password_change(): void
    {
        // Locked by default without X-Analytics-Unlock header
        $this->withFactory('factory_1', $this->token1)
            ->getJson('/api/v1/analytics/summary')
            ->assertStatus(403);

        // Operational overview stays accessible WITHOUT unlocking summary KPIs and leaks NO KPI totals
        $overviewRes = $this->withFactory('factory_1', $this->token1)
            ->getJson('/api/v1/analytics/overview')
            ->assertOk()
            ->assertJsonStructure(['data' => ['low_stock_items', 'pending_cheques', 'top_creditors', 'top_debtors']]);
        $overviewData = (array) $overviewRes->json('data');
        foreach (['net_sales', 'net_purchases', 'expenses', 'net_profit', 'cogs', 'gross_profit', 'receivables', 'payables'] as $secretKey) {
            $this->assertArrayNotHasKey($secretKey, $overviewData);
        }

        // Wrong password returns 422 and keeps analytics locked
        $this->withFactory('factory_1', $this->token1)
            ->postJson('/api/v1/analytics/unlock', ['password' => 'wrong-pass'])
            ->assertStatus(422)
            ->assertJsonPath('errors.password.0', 'كلمة المرور غير صحيحة — ستبقى الإحصائيات مخفية');

        $this->withFactory('factory_1', $this->token1)
            ->getJson('/api/v1/analytics/summary')
            ->assertStatus(403);

        // Correct password unlocks factory_1 only
        $unlock1 = $this->unlockAnalytics('factory_1', $this->token1, '123456');
        $this->withFactory('factory_1', $this->token1)
            ->withHeader('X-Analytics-Unlock', $unlock1)
            ->getJson('/api/v1/analytics/summary')
            ->assertOk();

        // Cross-factory isolation: factory_1 unlock token MUST be rejected on factory_2
        $this->withFactory('factory_2', $this->token2)
            ->withHeader('X-Analytics-Unlock', $unlock1)
            ->getJson('/api/v1/analytics/summary')
            ->assertStatus(403);

        // Password change immediately invalidates existing analytics unlock token
        $this->withFactory('factory_1', $this->token1)
            ->putJson('/api/v1/settings/password', [
                'current_password' => '123456',
                'password' => 'NewStrongPass#2027',
                'password_confirmation' => 'NewStrongPass#2027',
            ])
            ->assertOk();

        $this->withFactory('factory_1', $this->token1)
            ->withHeader('X-Analytics-Unlock', $unlock1)
            ->getJson('/api/v1/analytics/summary')
            ->assertStatus(403);

        // New password unlocks analytics again
        $unlockAfterChange = $this->unlockAnalytics('factory_1', $this->token1, 'NewStrongPass#2027');
        $this->withFactory('factory_1', $this->token1)
            ->withHeader('X-Analytics-Unlock', $unlockAfterChange)
            ->getJson('/api/v1/analytics/summary')
            ->assertOk();
    }

    public function test_full_ledger_and_invoices_preserve_exact_previous_balance_for_trader_and_supplier(): void
    {
        // Trader with opening balance 2,000.00
        $traderId = (int) $this->withFactory('factory_1', $this->token1)->postJson('/api/v1/parties', [
            'name' => 'تاجر رصيد سابق',
            'type' => 'trader',
            'opening_balance' => '2000.00',
        ])->assertCreated()->json('data.id');

        // Zero-opening trader
        $zeroTraderId = (int) $this->withFactory('factory_1', $this->token1)->postJson('/api/v1/parties', [
            'name' => 'تاجر صفر',
            'type' => 'trader',
            'opening_balance' => '0.00',
        ])->assertCreated()->json('data.id');

        // Supplier with opening balance 4,000.00
        $supplierId = (int) $this->withFactory('factory_1', $this->token1)->postJson('/api/v1/parties', [
            'name' => 'مورد رصيد سابق',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
            'opening_balance' => '4000.00',
        ])->assertCreated()->json('data.id');

        app(FactoryConnectionSwitcherInterface::class)->useFactory('factory_1');
        $fabric = Item::query()->create([
            'code' => 'FAB-PB',
            'name' => 'قماش اختبار',
            'type' => 'fabric',
            'unit' => 'kg',
            'default_cost_price' => '100.00',
            'is_active' => true,
        ]);
        $finished = Item::query()->create([
            'code' => 'FIN-PB',
            'name' => 'عباية اختبار',
            'type' => 'finished',
            'unit' => 'piece',
            'default_cost_price' => '50.00',
            'default_sale_price' => '100.00',
            'is_active' => true,
        ]);

        // Purchase invoice #1: 4000 opening -> total 5000, paid 2000, remaining 3000 -> total_with_previous 7000
        $pinv = $this->withFactory('factory_1', $this->token1)->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplierId,
            'invoice_date' => now()->toDateString(),
            'paid_amount' => '2000.00',
            'payment_method' => 'cash',
            'items' => [['item_id' => $fabric->id, 'gross_quantity' => '50.000', 'unit_price' => '100.00']],
        ])->assertCreated()->json('data');

        $this->assertSame('4000.00', $pinv['previous_balance_snapshot']);
        $this->assertSame('3000.00', $pinv['remaining_amount']);
        $this->assertSame('7000.00', $pinv['total_with_previous']);

        // Produce 20 finished pieces so we can sell to trader
        $this->withFactory('factory_1', $this->token1)->postJson('/api/v1/production-batches', [
            'finished_item_id' => $finished->id,
            'produced_quantity' => '20.000',
            'batch_date' => now()->toDateString(),
            'materials' => [['item_id' => $fabric->id, 'quantity_used' => '10.000']],
        ])->assertCreated();

        // Sales invoice #1: 2000 opening -> total 1000, paid 400, remaining 600 -> total_with_previous 2600
        $sinv = $this->withFactory('factory_1', $this->token1)->postJson('/api/v1/sales-invoices', [
            'party_id' => $traderId,
            'invoice_date' => now()->toDateString(),
            'paid_amount' => '400.00',
            'payment_method' => 'cash',
            'items' => [['item_id' => $finished->id, 'quantity' => '10.000', 'unit_price' => '100.00', 'price_mode' => 'piece']],
        ])->assertCreated()->json('data');

        $this->assertSame('2000.00', $sinv['previous_balance_snapshot']);
        $this->assertSame('600.00', $sinv['remaining_amount']);
        $this->assertSame('2600.00', $sinv['total_with_previous']);

        // Sales invoice #2: previous balance MUST reflect prior invoice (2600.00, NOT just opening 2000.00!)
        $sinv2 = $this->withFactory('factory_1', $this->token1)->postJson('/api/v1/sales-invoices', [
            'party_id' => $traderId,
            'invoice_date' => now()->toDateString(),
            'paid_amount' => '0.00',
            'payment_method' => 'cash',
            'items' => [['item_id' => $finished->id, 'quantity' => '5.000', 'unit_price' => '100.00', 'price_mode' => 'piece']],
        ])->assertCreated()->json('data');

        $this->assertSame('2600.00', $sinv2['previous_balance_snapshot']);
        $this->assertSame('3100.00', $sinv2['total_with_previous']);

        // Full history ledger (from = null) MUST fold opening_balance into opening_balance field (NOT 0.00!)
        $traderLedger = $this->withFactory('factory_1', $this->token1)
            ->getJson("/api/v1/parties/{$traderId}/ledger")
            ->assertOk()
            ->json('data');
        $this->assertSame('2000.00', $traderLedger['opening_balance']);
        $this->assertSame('1500.00', $traderLedger['total_additions']);
        $this->assertSame('400.00', $traderLedger['total_deductions']);
        $this->assertSame('3100.00', $traderLedger['closing_balance']);

        $supplierLedger = $this->withFactory('factory_1', $this->token1)
            ->getJson("/api/v1/parties/{$supplierId}/ledger")
            ->assertOk()
            ->json('data');
        $this->assertSame('4000.00', $supplierLedger['opening_balance']);
        $this->assertSame('7000.00', $supplierLedger['closing_balance']);

        $zeroLedger = $this->withFactory('factory_1', $this->token1)
            ->getJson("/api/v1/parties/{$zeroTraderId}/ledger")
            ->assertOk()
            ->json('data');
        $this->assertSame('0.00', $zeroLedger['opening_balance']);
        $this->assertSame('0.00', $zeroLedger['closing_balance']);
    }

    public function test_analytics_receivables_and_payables_report_signed_net_balances_including_negatives(): void
    {
        $unlock = $this->unlockAnalytics('factory_1', $this->token1, '123456');

        // Case 1: single trader with -2,000.00 and single supplier with -1,500.00
        $this->withFactory('factory_1', $this->token1)->postJson('/api/v1/parties', [
            'name' => 'تاجر رصيد سالب',
            'type' => 'trader',
            'opening_balance' => '-2000.00',
        ])->assertCreated();

        $this->withFactory('factory_1', $this->token1)->postJson('/api/v1/parties', [
            'name' => 'مورد رصيد سالب',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
            'opening_balance' => '-1500.00',
        ])->assertCreated();

        $this->withFactory('factory_1', $this->token1)
            ->withHeader('X-Analytics-Unlock', $unlock)
            ->getJson('/api/v1/analytics/summary')
            ->assertOk()
            ->assertJsonPath('data.receivables', '-2000.00')
            ->assertJsonPath('data.payables', '-1500.00')
            ->assertJsonPath('data.trader_advances', '2000.00')
            ->assertJsonPath('data.supplier_advances', '1500.00');

        // Case 2: mix positive and negative balances -> exact signed net for both traders and suppliers
        $this->withFactory('factory_1', $this->token1)->postJson('/api/v1/parties', [
            'name' => 'تاجر رصيد موجب',
            'type' => 'trader',
            'opening_balance' => '5000.00',
        ])->assertCreated();

        $this->withFactory('factory_1', $this->token1)->postJson('/api/v1/parties', [
            'name' => 'مورد رصيد موجب',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
            'opening_balance' => '4000.00',
        ])->assertCreated();

        $this->withFactory('factory_1', $this->token1)
            ->withHeader('X-Analytics-Unlock', $unlock)
            ->getJson('/api/v1/analytics/summary')
            ->assertOk()
            ->assertJsonPath('data.receivables', '3000.00')
            ->assertJsonPath('data.payables', '2500.00')
            ->assertJsonPath('data.trader_advances', '2000.00')
            ->assertJsonPath('data.supplier_advances', '1500.00');
    }

    public function test_settings_saves_and_exposes_management_line_per_factory(): void
    {
        $this->withFactory('factory_1', $this->token1)
            ->putJson('/api/v1/settings', [
                'factory_name' => 'مصنع الطنطاوي 1',
                'subtitle' => 'للملابس الداخلية',
                'management_line' => 'تحت إدارة الحاج كمال الطنطاوي',
                'phones' => '01030057511',
                'address' => 'المحلة الكبرى',
            ])
            ->assertOk()
            ->assertJsonPath('data.management_line', 'تحت إدارة الحاج كمال الطنطاوي');

        $this->withFactory('factory_1', $this->token1)
            ->getJson('/api/v1/settings')
            ->assertOk()
            ->assertJsonPath('data.management_line', 'تحت إدارة الحاج كمال الطنطاوي');

        // Factory isolation: factory_2 remains unaffected
        $this->withFactory('factory_2', $this->token2)
            ->getJson('/api/v1/settings')
            ->assertOk()
            ->assertJsonPath('data.management_line', null);
    }

    private function withFactory(string $factory, string $token): self
    {
        return $this->flushHeaders()->withHeaders([
            'X-Factory' => $factory,
            'Authorization' => "Bearer {$token}",
        ]);
    }
}
