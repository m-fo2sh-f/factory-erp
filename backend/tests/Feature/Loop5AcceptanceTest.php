<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Attachments\Models\Attachment;
use App\Modules\Auth\Models\User;
use App\Modules\Catalog\Models\Item;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Inventory\Models\StockLot;
use App\Modules\Parties\Models\Party;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Returns\Models\ReturnItem;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class Loop5AcceptanceTest extends TestCase
{
    private string $ownerToken = '';

    private string $operatorToken = '';

    protected function setUp(): void
    {
        parent::setUp();

        Artisan::call('factories:migrate', ['--fresh' => true]);
        Artisan::call('factories:seed');

        $this->ownerToken = (string) $this->flushHeaders()
            ->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', ['username' => 'admin', 'password' => '123456'])
            ->assertOk()
            ->json('data.token');
        $this->analyticsUnlockHeader = $this->unlockAnalytics('factory_1', $this->ownerToken);

        app(FactoryConnectionSwitcherInterface::class)->useFactory('factory_1');
        $operator = User::query()->create([
            'name' => 'مشغل',
            'username' => 'op_l5',
            'password' => Hash::make('StrongPass123!'),
            'role' => 'operator',
            'is_active' => true,
        ]);
        $this->operatorToken = $operator->createToken('test')->plainTextToken;
    }

    public function test_login_and_cheque_lifecycle_are_audited_and_cancelled_discount_preserves_period(): void
    {
        // Login audit exists from setUp()
        $this->assertTrue(DB::table('audit_logs')->where('action', 'auth.login')->exists());

        $traderId = (int) $this->asOwner()->postJson('/api/v1/parties', [
            'name' => 'تاجر خصم', 'type' => 'trader', 'opening_balance' => '500.00',
        ])->assertCreated()->json('data.id');
        $this->assertTrue(DB::table('audit_logs')->where('action', 'party.opening_balance_created')->exists());

        // Discount recorded in 2026-12-10, cancelled today -> Dec keeps discount, today reverses it
        $this->travelTo('2026-12-10 10:00:00');
        $discountId = (int) $this->asOwner()->postJson('/api/v1/payments', [
            'party_id' => $traderId, 'kind' => 'discount', 'method' => 'discount', 'amount' => '100.00', 'payment_date' => '2026-12-10',
        ])->assertCreated()->json('data.id');

        // Pending cheque cleared -> audited
        $chqId = (int) $this->asOwner()->postJson('/api/v1/payments', [
            'party_id' => $traderId, 'kind' => 'payment', 'method' => 'cheque', 'amount' => '200.00', 'payment_date' => '2026-12-10', 'due_date' => '2026-12-20',
        ])->assertCreated()->json('data.id');
        $this->asOwner()->postJson("/api/v1/payments/{$chqId}/clear")->assertOk();
        $this->assertTrue(DB::table('audit_logs')->where('action', 'payment.cheque_cleared')->exists());

        // Bounce cheque -> audited
        $chq2Id = (int) $this->asOwner()->postJson('/api/v1/payments', [
            'party_id' => $traderId, 'kind' => 'payment', 'method' => 'cheque', 'amount' => '50.00', 'payment_date' => '2026-12-10', 'due_date' => '2026-12-25',
        ])->assertCreated()->json('data.id');
        $this->asOwner()->postJson("/api/v1/payments/{$chq2Id}/bounce")->assertOk();
        $this->assertTrue(DB::table('audit_logs')->where('action', 'payment.cheque_bounced')->exists());

        // Cancel discount on 2026-12-26 -> cancelled_at saved & Dec 10 range preserves 100.00 while Dec 26 reverses -100.00
        $this->travelTo('2026-12-26 12:00:00');
        $this->asOwner()->postJson("/api/v1/payments/{$discountId}/cancel")->assertOk();

        $dec10 = $this->asOwner()->getJson('/api/v1/analytics/summary?from=2026-12-10&to=2026-12-10')->assertOk()->json('data');
        $dec26 = $this->asOwner()->getJson('/api/v1/analytics/summary?from=2026-12-26&to=2026-12-26')->assertOk()->json('data');
        $this->assertSame('100.00', $dec10['sales_discounts']);
        $this->assertSame('-100.00', $dec26['sales_discounts']);
    }

    public function test_rbac_blocks_operator_from_items_packaging_opening_balance_and_discounts(): void
    {
        $supplyId = (int) $this->asOwner()->postJson('/api/v1/items', [
            'name' => 'كيس ل5', 'type' => 'supply', 'unit' => 'piece', 'default_cost_price' => '1.00',
        ])->assertCreated()->json('data.id');

        // Operator blocked on catalog mutations & packaging recipe
        $this->asOperator()->postJson('/api/v1/items', ['name' => 'غير مسموح', 'type' => 'supply', 'unit' => 'piece'])->assertStatus(403);
        $this->asOperator()->putJson("/api/v1/items/{$supplyId}", ['name' => 'تعديل', 'type' => 'supply', 'unit' => 'piece', 'is_active' => false])->assertStatus(403);
        $this->asOperator()->putJson("/api/v1/items/{$supplyId}/packaging", ['items' => []])->assertStatus(403);

        // Operator blocked on non-zero opening balance on party creation
        $this->asOperator()->postJson('/api/v1/parties', [
            'name' => 'طرف برصيد', 'type' => 'trader', 'opening_balance' => '250.00',
        ])->assertStatus(422);

        // Operator blocked on invoice discount > 0
        $traderId = (int) $this->asOwner()->postJson('/api/v1/parties', ['name' => 'تاجر خصم مرفوض', 'type' => 'trader'])->assertCreated()->json('data.id');
        $this->asOperator()->postJson('/api/v1/sales-invoices', [
            'party_id' => $traderId,
            'invoice_date' => now()->toDateString(),
            'discount' => '50.00',
            'items' => [['item_id' => $supplyId, 'quantity' => '1', 'unit_price' => '100.00']],
        ])->assertStatus(422);
    }

    public function test_supplier_lots_filters_only_purchase_and_legacy_return_enforces_provenance_and_price(): void
    {
        $supplierId = (int) $this->asOwner()->postJson('/api/v1/parties', ['name' => 'مورد ل5', 'type' => 'supplier'])->assertCreated()->json('data.id');
        $fabricId = (int) $this->asOwner()->postJson('/api/v1/items', ['name' => 'قماش ل5', 'type' => 'fabric', 'unit' => 'kg', 'default_cost_price' => '100.00'])->assertCreated()->json('data.id');

        app(FactoryConnectionSwitcherInterface::class)->useFactory('factory_1');
        $nonPurchaseLot = StockLot::query()->create([
            'item_id' => $fabricId, 'party_id' => $supplierId, 'source_type' => 'opening', 'source_id' => 1,
            'unit_cost' => '100.0000', 'initial_qty' => '10.000', 'remaining_qty' => '10.000', 'received_date' => '2026-12-10',
        ]);
        $purchaseLot = StockLot::query()->create([
            'item_id' => $fabricId, 'party_id' => $supplierId, 'source_type' => 'purchase', 'source_id' => 99,
            'unit_cost' => '100.0000', 'initial_qty' => '10.000', 'remaining_qty' => '10.000', 'received_date' => '2026-12-15',
        ]);
        Item::query()->whereKey($fabricId)->update(['current_stock' => '20.000']);

        // supplier-lots endpoint returns ONLY purchase lot
        $lotsRes = $this->asOwner()->getJson("/api/v1/returns/supplier-lots?party_id={$supplierId}&search=ل5&per_page=10")->assertOk();
        $ids = collect($lotsRes->json('data'))->pluck('id')->all();
        $this->assertSame([$purchaseLot->id], $ids);

        // Reject non-purchase lot
        $this->asOwner()->postJson('/api/v1/returns', [
            'type' => 'purchase_return', 'party_id' => $supplierId, 'is_legacy' => true, 'legacy_reason' => 'تجربة رفض غير شراء',
            'return_date' => '2026-12-20',
            'items' => [['item_id' => $fabricId, 'original_lot_id' => $nonPurchaseLot->id, 'quantity' => '1.000', 'unit_price' => '100.00']],
        ])->assertStatus(422);

        // Reject return_date before lot received_date
        $this->asOwner()->postJson('/api/v1/returns', [
            'type' => 'purchase_return', 'party_id' => $supplierId, 'is_legacy' => true, 'legacy_reason' => 'تجربة تاريخ أسبق',
            'return_date' => '2026-12-12',
            'items' => [['item_id' => $fabricId, 'original_lot_id' => $purchaseLot->id, 'quantity' => '1.000', 'unit_price' => '100.00']],
        ])->assertStatus(422);

        // Reject price deviation without override_reason
        $this->asOwner()->postJson('/api/v1/returns', [
            'type' => 'purchase_return', 'party_id' => $supplierId, 'is_legacy' => true, 'legacy_reason' => 'تجربة انحراف سعر',
            'return_date' => '2026-12-20',
            'items' => [['item_id' => $fabricId, 'original_lot_id' => $purchaseLot->id, 'quantity' => '1.000', 'unit_price' => '150.00']],
        ])->assertStatus(422);
    }

    public function test_packaging_enforces_exact_qty_and_cancelling_unlotted_damaged_return_fails_loudly(): void
    {
        $finId = (int) $this->asOwner()->postJson('/api/v1/items', ['name' => 'موديل ل5', 'type' => 'finished', 'unit' => 'piece'])->assertCreated()->json('data.id');
        $fabId = (int) $this->asOwner()->postJson('/api/v1/items', ['name' => 'قماش انتاج ل5', 'type' => 'fabric', 'unit' => 'kg'])->assertCreated()->json('data.id');
        $bagId = (int) $this->asOwner()->postJson('/api/v1/items', ['name' => 'كيس انتاج ل5', 'type' => 'supply', 'unit' => 'piece'])->assertCreated()->json('data.id');

        $this->asOwner()->putJson("/api/v1/items/{$finId}/packaging", [
            'items' => [['supply_item_id' => $bagId, 'qty_per_piece' => '1.000']],
        ])->assertOk();

        $this->asOwner()->postJson('/api/v1/stock-adjustments', ['item_id' => $fabId, 'adjustment_type' => 'opening_stock', 'quantity' => '20', 'unit_cost' => '10.00', 'adjustment_date' => now()->toDateString()])->assertCreated();
        $this->asOwner()->postJson('/api/v1/stock-adjustments', ['item_id' => $bagId, 'adjustment_type' => 'opening_stock', 'quantity' => '20', 'unit_cost' => '1.00', 'adjustment_date' => now()->toDateString()])->assertCreated();

        // EXCESS packaging (12 instead of exact 10) MUST be rejected unless owner skip_packaging_reason provided
        $this->asOwner()->postJson('/api/v1/production-batches', [
            'finished_item_id' => $finId, 'produced_quantity' => '10', 'batch_date' => now()->toDateString(),
            'materials' => [
                ['item_id' => $fabId, 'quantity_used' => '5'],
                ['item_id' => $bagId, 'quantity_used' => '12'],
            ],
        ])->assertStatus(422);

        // Unlotted legacy damaged sales return cancel MUST fail loudly (422)
        app(FactoryConnectionSwitcherInterface::class)->useFactory('factory_1');
        $trader = Party::query()->create(['name' => 'تاجر تالف ل5', 'type' => 'trader']);
        $retDoc = ReturnDocument::query()->create([
            'return_number' => 'SRT-OLD-DMG', 'type' => 'sales_return', 'party_id' => $trader->id,
            'return_date' => now()->toDateString(), 'total_amount' => '100.00', 'status' => 'posted', 'created_by' => 1,
        ]);
        ReturnItem::query()->create([
            'return_id' => $retDoc->id, 'item_id' => $finId, 'quantity' => '1.000', 'unit_price' => '100.00',
            'subtotal' => '100.00', 'condition' => 'damaged',
        ]);

        $this->asOwner()->postJson("/api/v1/returns/{$retDoc->id}/cancel")->assertStatus(422);
    }

    public function test_repair_legacy_cogs_requires_single_return_number_is_idempotent_and_purge_command_works(): void
    {
        app(FactoryConnectionSwitcherInterface::class)->useFactory('factory_1');
        $trader = Party::query()->create(['name' => 'تاجر إصلاح', 'type' => 'trader']);
        $fin = Item::query()->create(['code' => 'FIN-REP', 'name' => 'موديل إصلاح', 'type' => 'finished', 'unit' => 'piece', 'pieces_per_unit' => 1, 'current_stock' => '5.000']);
        $ret = ReturnDocument::query()->create([
            'return_number' => 'SRT-REP-01', 'type' => 'sales_return', 'party_id' => $trader->id,
            'return_date' => now()->toDateString(), 'total_amount' => '500.00', 'status' => 'posted', 'created_by' => 1,
        ]);
        $line = ReturnItem::query()->create([
            'return_id' => $ret->id, 'item_id' => $fin->id, 'quantity' => '5.000', 'unit_price' => '100.00',
            'subtotal' => '500.00', 'unit_cost' => '0.0000', 'cogs_amount' => '0.00', 'condition' => 'good',
        ]);
        StockLot::query()->create([
            'item_id' => $fin->id, 'source_type' => 'sales_return', 'source_id' => $line->id,
            'unit_cost' => '0.0000', 'initial_qty' => '5.000', 'remaining_qty' => '5.000', 'received_date' => now()->toDateString(),
        ]);

        // Missing --return-number on --apply MUST fail
        $this->assertSame(1, Artisan::call('returns:repair-legacy-cogs', [
            '--factory' => 'factory_1', '--unit-cost' => '12.50', '--reason' => 'سبب موثق طويل للاختبار', '--backup-confirmed' => true, '--apply' => true,
        ]));

        // Single --return-number succeeds once
        $this->assertSame(0, Artisan::call('returns:repair-legacy-cogs', [
            '--factory' => 'factory_1', '--return-number' => 'SRT-REP-01', '--unit-cost' => '12.50', '--reason' => 'سبب موثق طويل للاختبار', '--backup-confirmed' => true, '--apply' => true,
        ]));

        // Second apply MUST be idempotent (exit 0 without mutating cost/audit again)
        $this->assertSame(0, Artisan::call('returns:repair-legacy-cogs', [
            '--factory' => 'factory_1', '--return-number' => 'SRT-REP-01', '--unit-cost' => '15.00', '--reason' => 'سبب موثق طويل للاختبار', '--backup-confirmed' => true, '--apply' => true,
        ]));
        $this->assertSame('12.5000', (string) $line->fresh()->unit_cost);

        // Soft-deleted attachment purge command
        Storage::fake('local');
        Storage::disk('local')->put('factory_1/attachments/old.jpg', 'img');
        Attachment::query()->create([
            'attachable_type' => 'sales_invoice', 'attachable_id' => 1, 'file_path' => 'factory_1/attachments/old.jpg',
            'original_name' => 'old.jpg', 'mime_type' => 'image/jpeg', 'size_bytes' => 3, 'uploaded_by' => 1, 'deleted_at' => now()->subDays(100), 'created_at' => now()->subDays(100),
        ]);
        $this->assertSame(0, Artisan::call('attachments:purge-deleted', ['--factory' => 'factory_1', '--days' => 90, '--apply' => true]));
        $this->assertFalse(Storage::disk('local')->exists('factory_1/attachments/old.jpg'));
    }

    private function asOwner(): static
    {
        return $this->flushHeaders()->withHeader('X-Factory', 'factory_1')->withToken($this->ownerToken);
    }

    private function asOperator(): static
    {
        return $this->flushHeaders()->withHeader('X-Factory', 'factory_1')->withToken($this->operatorToken);
    }
}
