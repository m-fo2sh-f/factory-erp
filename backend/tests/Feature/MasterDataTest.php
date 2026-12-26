<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Catalog\Models\Item;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Parties\Contracts\PartyLedgerInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Models\PartyLedgerEntry;
use App\Support\Sequences\NumberSequenceInterface;
use InvalidArgumentException;
use Tests\Concerns\UsesMultiFactoryDatabases;
use Tests\TestCase;

class MasterDataTest extends TestCase
{
    use UsesMultiFactoryDatabases;

    private string $token1;

    private string $token2;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpMultiFactories();

        $this->token1 = (string) $this->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', ['username' => 'admin', 'password' => '123456'])
            ->assertOk()->json('data.token');

        $this->token2 = (string) $this->withHeader('X-Factory', 'factory_2')
            ->postJson('/api/v1/auth/login', ['username' => 'admin', 'password' => '123456'])
            ->assertOk()->json('data.token');
    }

    public function test_enforces_auth_and_factory_isolation_on_all_master_data_routes(): void
    {
        $item1 = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'قماش مصنع 1',
            'type' => 'fabric',
            'unit' => 'kg',
        ])->assertStatus(201)->json('data');

        $party1 = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'تاجر مصنع 1',
            'type' => 'trader',
        ])->assertStatus(201)->json('data');

        // Unauthenticated -> 401
        $this->flushHeaders()->withHeader('X-Factory', 'factory_1')
            ->getJson('/api/v1/items')->assertStatus(401);
        $this->flushHeaders()->withHeader('X-Factory', 'factory_1')
            ->getJson('/api/v1/parties')->assertStatus(401);

        // Missing X-Factory with valid token -> 422
        $this->flushHeaders()->withHeader('Authorization', "Bearer {$this->token1}")
            ->getJson('/api/v1/items')->assertStatus(422);
        $this->flushHeaders()->withHeader('Authorization', "Bearer {$this->token1}")
            ->getJson('/api/v1/parties')->assertStatus(422);

        // Cross-factory token -> 401
        $this->flushHeaders()->withHeaders([
            'X-Factory' => 'factory_2',
            'Authorization' => "Bearer {$this->token1}",
        ])->getJson('/api/v1/items')->assertStatus(401);

        // Factory 2 querying Factory 1 item/party ID -> 404
        $this->withFactory2()->getJson("/api/v1/items/{$item1['id']}")->assertStatus(404);
        $this->withFactory2()->getJson("/api/v1/parties/{$party1['id']}")->assertStatus(404);

        // Show endpoints work inside owning factory
        $this->withFactory1()->getJson("/api/v1/items/{$item1['id']}")
            ->assertOk()
            ->assertJsonPath('data.name', 'قماش مصنع 1');
        $this->withFactory1()->getJson("/api/v1/parties/{$party1['id']}")
            ->assertOk()
            ->assertJsonPath('data.name', 'تاجر مصنع 1');
    }

    public function test_rejects_json_floats_query_arrays_and_escapes_like_wildcards(): void
    {
        // Float JSON inputs MUST return 422 (never TypeError 500!)
        $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'تاجر',
            'type' => 'trader',
            'opening_balance' => 122200.5,
        ])->assertStatus(422)->assertJsonPath('errors.opening_balance.0', 'يجب إرسال رصيد أول المدة كنص رقمي دقيق');

        $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بيجامة',
            'type' => 'finished',
            'unit' => 'dozen',
            'default_cost_price' => 122.5,
        ])->assertStatus(422)->assertJsonPath('errors.default_cost_price.0', 'يجب إرسال سعر الشراء كنص رقمي دقيق');

        $finished = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بيجامة 100%',
            'type' => 'finished',
            'unit' => 'dozen',
        ])->assertStatus(201)->json('data');

        $bag = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'كيس عادي',
            'type' => 'supply',
            'unit' => 'piece',
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->putJson("/api/v1/items/{$finished['id']}/packaging", [
            'items' => [['supply_item_id' => $bag['id'], 'qty_per_piece' => 0.5]],
        ])->assertStatus(422)->assertJsonStructure(['errors' => ['items.0.qty_per_piece']]);

        // Query string array injection MUST return 422 (never 500!)
        $this->withFactory1()->getJson('/api/v1/items?search[]=abc')->assertStatus(422);
        $this->withFactory1()->getJson('/api/v1/items?type[]=fabric')->assertStatus(422);
        $this->withFactory1()->getJson('/api/v1/parties?search[]=abc')->assertStatus(422);
        $this->withFactory1()->getJson('/api/v1/parties?type[]=trader')->assertStatus(422);

        // Literal % wildcard search matches ONLY the item containing "%"
        $this->withFactory1()->getJson('/api/v1/items?search=%25')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.name', 'بيجامة 100%');

        // Negative min_stock rejected
        $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'سالب',
            'type' => 'fabric',
            'unit' => 'kg',
            'min_stock' => '-5.000',
        ])->assertStatus(422);

        // qty_per_piece = 0 and duplicate supply rejected
        $this->withFactory1()->putJson("/api/v1/items/{$finished['id']}/packaging", [
            'items' => [['supply_item_id' => $bag['id'], 'qty_per_piece' => '0.000']],
        ])->assertStatus(422);

        $this->withFactory1()->putJson("/api/v1/items/{$finished['id']}/packaging", [
            'items' => [
                ['supply_item_id' => $bag['id'], 'qty_per_piece' => '1.000'],
                ['supply_item_id' => $bag['id'], 'qty_per_piece' => '2.000'],
            ],
        ])->assertStatus(422);

        // Empty array clears packaging cleanly
        $this->withFactory1()->putJson("/api/v1/items/{$finished['id']}/packaging", [
            'items' => [],
        ])->assertOk()->assertJsonCount(0, 'data.packaging_defaults');
    }

    public function test_creates_updates_items_with_auto_codes_packaging_and_damaged_stock_guards(): void
    {
        $fabric = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'قماش فاسيه مكس',
            'type' => 'fabric',
            'unit' => 'kg',
            'description' => 'قماش داخلي وزن ثقيل',
            'min_stock' => '100.500',
            'default_cost_price' => '122.00',
        ])->assertStatus(201)
            ->assertJsonPath('data.code', 'FAB-0001')
            ->assertJsonPath('data.pieces_per_unit', 1)
            ->json('data');

        // Updating name keeping same code, unit/type changeable while stock=0, clearing sale price
        $this->withFactory1()->putJson("/api/v1/items/{$fabric['id']}", [
            'code' => 'FAB-0001',
            'name' => 'قماش فاسيه محدث',
            'type' => 'fabric',
            'unit' => 'kg',
            'default_cost_price' => '125.00',
            'default_sale_price' => null,
        ])->assertOk()
            ->assertJsonPath('data.name', 'قماش فاسيه محدث')
            ->assertJsonPath('data.default_sale_price', null);

        $this->withFactory1()->postJson('/api/v1/items', [
            'code' => 'SUP-0001',
            'name' => 'كيس تغليف وسط',
            'type' => 'supply',
            'unit' => 'piece',
            'default_cost_price' => '0.50',
        ])->assertStatus(201)->assertJsonPath('data.code', 'SUP-0001');

        $poster = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بوستر بيجامة زرار',
            'type' => 'supply',
            'unit' => 'piece',
            'default_cost_price' => '1.25',
        ])->assertStatus(201)->assertJsonPath('data.code', 'SUP-0002')->json('data');

        $finished = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بيجامة زرار',
            'type' => 'finished',
            'unit' => 'dozen',
            'min_stock' => '10.000',
            'default_cost_price' => '1200.00',
            'default_sale_price' => '1710.00',
        ])->assertStatus(201)
            ->assertJsonPath('data.code', 'FIN-0001')
            ->assertJsonPath('data.pieces_per_unit', 12)
            ->json('data');

        // Reject packaging sync on non-finished or with non-supply item
        $this->withFactory1()->putJson("/api/v1/items/{$fabric['id']}/packaging", [
            'items' => [['supply_item_id' => $poster['id'], 'qty_per_piece' => '1.000']],
        ])->assertStatus(422);

        $this->withFactory1()->putJson("/api/v1/items/{$finished['id']}/packaging", [
            'items' => [['supply_item_id' => $fabric['id'], 'qty_per_piece' => '1.000']],
        ])->assertStatus(422);

        // Valid sync
        $this->withFactory1()->putJson("/api/v1/items/{$finished['id']}/packaging", [
            'items' => [['supply_item_id' => $poster['id'], 'qty_per_piece' => '1.000']],
        ])->assertOk()->assertJsonCount(1, 'data.packaging_defaults');

        // Block type change when referenced in packaging
        $this->withFactory1()->putJson("/api/v1/items/{$poster['id']}", [
            'name' => 'بوستر بيجامة زرار',
            'type' => 'fabric',
            'unit' => 'piece',
        ])->assertStatus(422);

        // Block unit/type change when damaged_stock > 0 even if current_stock == 0
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        Item::query()->where('id', $finished['id'])->update(['damaged_stock' => '2.000']);

        $this->withFactory1()->putJson("/api/v1/items/{$finished['id']}", [
            'name' => 'بيجامة زرار',
            'type' => 'finished',
            'unit' => 'piece',
        ])->assertStatus(422)
            ->assertJsonPath('errors.unit.0', 'لا يمكن تغيير وحدة القياس طالما يوجد رصيد فعلي أو حركات مسجلة لهذا الصنف');

        // Low stock filter excludes inactive items
        Item::query()->where('id', $fabric['id'])->update(['current_stock' => '10.000', 'is_active' => false]);
        Item::query()->where('id', $finished['id'])->update(['current_stock' => '5.000']);

        $this->withFactory1()->getJson('/api/v1/items?low_stock=1')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.name', 'بيجامة زرار')
            ->assertJsonPath('summary.low_stock_count', 1);

        // Axios sends 'true'/'false' strings for query booleans
        $this->withFactory1()->getJson('/api/v1/items?low_stock=true&active_only=true')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.name', 'بيجامة زرار');

        $this->withFactory1()->getJson('/api/v1/items?per_page=999')
            ->assertStatus(422)
            ->assertJsonPath('errors.per_page.0', 'عدد العناصر في الصفحة لا يمكن أن يزيد عن 100');

        $this->withFactory1()->getJson('/api/v1/items?page=0')
            ->assertStatus(422)
            ->assertJsonPath('errors.page.0', 'رقم الصفحة يجب أن يكون 1 على الأقل');

        // Search by code and filter by active_only/type
        $this->withFactory1()->getJson('/api/v1/items?search=FIN-0001&active_only=1&type=finished')
            ->assertOk()
            ->assertJsonCount(1, 'data');

        // Same code allowed in Factory 2
        $this->withFactory2()->postJson('/api/v1/items', [
            'code' => 'SUP-0001',
            'name' => 'كيس مصنع 2',
            'type' => 'supply',
            'unit' => 'piece',
        ])->assertStatus(201);
    }

    public function test_parties_opening_balances_filters_ledger_guards_and_last_price(): void
    {
        $trader = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'الحاج السيد عبد النعيم',
            'phone' => '01001112223',
            'type' => 'trader',
            'supplier_category' => 'fabric',
            'opening_balance' => '122200.50',
        ])->assertStatus(201)
            ->assertJsonPath('data.supplier_category', null)
            ->assertJsonPath('data.current_balance', '122200.50')
            ->json('data');

        $supplier = $this->withFactory1()->postJson('/api/v1/parties', [
            'name' => 'شركة إيمان وشيرين',
            'type' => 'supplier',
            'supplier_category' => 'fabric',
            'opening_balance' => '-1000.00',
        ])->assertStatus(201)
            ->assertJsonPath('data.current_balance', '-1000.00')
            ->json('data');

        // Update opening_balance to zero removes opening ledger row & zeroes current_balance
        $this->withFactory1()->putJson("/api/v1/parties/{$supplier['id']}", [
            'name' => 'شركة إيمان وشيرين',
            'opening_balance' => '0.00',
        ])->assertOk()
            ->assertJsonPath('data.opening_balance', '0.00')
            ->assertJsonPath('data.current_balance', '0.00');

        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        // Append-only reversal preserves original opening entry and zeroes balance safely
        $this->assertSame(1, PartyLedgerEntry::query()->where('party_id', $supplier['id'])->where('entry_type', 'opening_balance')->count());
        $this->assertSame(1, PartyLedgerEntry::query()->where('party_id', $supplier['id'])->where('entry_type', 'reversal')->count());

        // Search & filter parties
        $this->withFactory1()->getJson('/api/v1/parties?type=supplier&supplier_category=fabric&search=إيمان&active_only=true')
            ->assertOk()
            ->assertJsonCount(1, 'data');
        $this->withFactory1()->getJson('/api/v1/parties?per_page=0')
            ->assertStatus(422)
            ->assertJsonPath('errors.per_page.0', 'عدد العناصر في الصفحة يجب أن يكون 1 على الأقل');
        $this->withFactory1()->getJson('/api/v1/parties?search=01001112223')
            ->assertOk()
            ->assertJsonCount(1, 'data');

        // Ledger append & guard against both addition and deduction > 0 in same row
        $ledger = $this->app->make(PartyLedgerInterface::class);
        $ledger->appendEntry(
            partyId: (int) $trader['id'],
            entryType: 'payment',
            transactionDate: '2026-12-20',
            addition: '0.00',
            deduction: '5000.00',
            description: 'دفعة نقدي',
        );

        $this->assertSame('117200.50', (string) Party::query()->findOrFail($trader['id'])->current_balance);

        $this->withFactory1()->putJson("/api/v1/parties/{$trader['id']}", [
            'name' => 'الحاج السيد عبد النعيم',
            'opening_balance' => '100000.00',
        ])->assertStatus(422);

        // Last price with null default_sale_price returns 0.00, missing item_id -> 422
        $noPriceItem = $this->withFactory1()->postJson('/api/v1/items', [
            'name' => 'بيجامة بدون سعر',
            'type' => 'finished',
            'unit' => 'dozen',
            'default_cost_price' => '1000.00',
        ])->assertStatus(201)->json('data');

        $this->withFactory1()->getJson("/api/v1/parties/{$trader['id']}/last-price?item_id={$noPriceItem['id']}")
            ->assertOk()
            ->assertJsonPath('data.unit_price', '0.00')
            ->assertJsonPath('data.source', 'item_default_sale_price');

        $this->withFactory1()->getJson("/api/v1/parties/{$supplier['id']}/last-price?item_id={$noPriceItem['id']}")
            ->assertOk()
            ->assertJsonPath('data.unit_price', '1000.00')
            ->assertJsonPath('data.source', 'item_default_cost_price');

        $this->withFactory1()->getJson("/api/v1/parties/{$trader['id']}/last-price")
            ->assertStatus(422);

        // Ledger rejects simultaneous positive addition & deduction
        $this->expectException(InvalidArgumentException::class);
        $ledger->appendEntry(
            partyId: (int) $trader['id'],
            entryType: 'payment',
            transactionDate: '2026-12-20',
            addition: '10.00',
            deduction: '5.00',
            description: 'قيد خاطئ',
        );
    }

    public function test_number_sequence_generates_isolated_monotonic_codes(): void
    {
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $sequences = $this->app->make(NumberSequenceInterface::class);

        $switcher->useFactory('factory_1');
        $this->assertSame('000001', $sequences->next('sales_invoice', '', 6, ''));
        $this->assertSame('000002', $sequences->next('sales_invoice', '', 6, ''));
        $this->assertSame('CUSTOM-0001', $sequences->next('custom_dynamic_seq', 'CUSTOM', 4, '-'));

        $switcher->useFactory('factory_2');
        $this->assertSame('000001', $sequences->next('sales_invoice', '', 6, ''));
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
