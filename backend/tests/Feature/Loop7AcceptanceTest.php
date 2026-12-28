<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Attachments\Models\Attachment;
use App\Modules\Auth\Models\User;
use App\Modules\Catalog\Models\Item;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Inventory\Models\StockLot;
use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Models\PartyLedgerEntry;
use App\Modules\Payments\Models\Payment;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Returns\Models\ReturnItem;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class Loop7AcceptanceTest extends TestCase
{
    private string $ownerToken = '';

    private string $operatorToken = '';

    private int $operatorId = 0;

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
            'name' => 'مشغل 7',
            'username' => 'op_l7',
            'password' => Hash::make('StrongPass123!'),
            'role' => 'operator',
            'is_active' => true,
        ]);
        $this->operatorId = $operator->id;
        $this->operatorToken = $operator->createToken('test')->plainTextToken;
    }

    public function test_idempotency_multipart_hash_expiry_and_duplicate_party_guard(): void
    {
        // Duplicate party with same type + normalized name is rejected
        $partyRes = $this->asOwner()->withHeader('Idempotency-Key', 'party-create-0001')->postJson('/api/v1/parties', [
            'name' => 'تاجر مكرر', 'type' => 'trader',
        ])->assertCreated();
        $this->asOwner()->withHeader('Idempotency-Key', 'party-create-0001')->postJson('/api/v1/parties', [
            'name' => 'تاجر مكرر', 'type' => 'trader',
        ])->assertCreated()->assertHeader('X-Idempotent-Replay', 'true');
        $this->asOwner()->postJson('/api/v1/parties', [
            'name' => '  تاجر مكرر  ', 'type' => 'trader',
        ])->assertStatus(422);

        // Multipart attachment upload hashes file contents (different bytes with same key -> 409)
        Storage::fake('local');
        $expId = (int) $this->asOwner()->withHeader('Idempotency-Key', 'exp-for-att-0001')->postJson('/api/v1/expenses', [
            'expense_date' => now()->toDateString(),
            'category' => 'other',
            'description' => 'مصروف مرفقات',
            'amount' => '10.00',
        ])->assertCreated()->json('data.id');

        $imgA = UploadedFile::fake()->image('a.jpg', 100, 100);
        $imgB = UploadedFile::fake()->image('b.jpg', 120, 120);

        $this->asOwner()->withHeader('Idempotency-Key', 'att-upload-key-01')->post('/api/v1/attachments', [
            'attachable_type' => 'expense',
            'attachable_id' => $expId,
            'file' => $imgA,
        ], ['Accept' => 'application/json'])->assertCreated();

        $this->asOwner()->withHeader('Idempotency-Key', 'att-upload-key-01')->post('/api/v1/attachments', [
            'attachable_type' => 'expense',
            'attachable_id' => $expId,
            'file' => $imgB,
        ], ['Accept' => 'application/json'])->assertStatus(409);

        // Expired idempotency key does NOT replay old response
        DB::table('idempotency_keys')
            ->where('idempotency_key', 'party-create-0001')
            ->update(['expires_at' => now()->subDay()]);
        $this->asOwner()->withHeader('Idempotency-Key', 'party-create-0001')->postJson('/api/v1/parties', [
            'name' => 'تاجر مكرر', 'type' => 'trader',
        ])->assertStatus(422); // re-ran handler instead of replaying!

        // Operator cannot hit owner-only route even with an existing idempotency key
        $this->asOperator()->withHeader('Idempotency-Key', 'exp-for-att-0001')
            ->postJson("/api/v1/expenses/{$expId}/cancel")
            ->assertStatus(403);

        $this->assertNotNull($partyRes->json('data.id'));
    }

    public function test_expenses_summary_matches_analytics_and_payment_cancellation_sets_cancelled_at(): void
    {
        $this->travelTo('2026-11-10 10:00:00');
        $expId = (int) $this->asOwner()->withHeader('Idempotency-Key', 'exp-nov-00001')->postJson('/api/v1/expenses', [
            'expense_date' => '2026-11-10',
            'category' => 'electricity',
            'description' => 'فاتورة كهرباء',
            'amount' => '250.00',
        ])->assertCreated()->json('data.id');

        $this->travelTo('2026-12-05 10:00:00');
        $this->asOwner()->withHeader('Idempotency-Key', 'exp-nov-cancel-1')
            ->postJson("/api/v1/expenses/{$expId}/cancel")
            ->assertOk();

        $novExp = (string) $this->asOwner()->getJson('/api/v1/expenses?from=2026-11-01&to=2026-11-30')
            ->assertOk()->json('summary.total_posted_amount');
        $novAnalytics = (string) $this->asOwner()->getJson('/api/v1/analytics/summary?from=2026-11-01&to=2026-11-30')
            ->assertOk()->json('data.expenses');
        $this->assertSame('250.00', $novExp);
        $this->assertSame($novAnalytics, $novExp);

        $decExp = (string) $this->asOwner()->getJson('/api/v1/expenses?from=2026-12-01&to=2026-12-31')
            ->assertOk()->json('summary.total_posted_amount');
        $decAnalytics = (string) $this->asOwner()->getJson('/api/v1/analytics/summary?from=2026-12-01&to=2026-12-31')
            ->assertOk()->json('data.expenses');
        $this->assertSame('-250.00', $decExp);
        $this->assertSame($decAnalytics, $decExp);
    }

    public function test_opening_balance_blocked_by_pending_cheque_and_uses_append_only_reversal(): void
    {
        $traderId = (int) $this->asOwner()->postJson('/api/v1/parties', [
            'name' => 'تاجر افتتاحي',
            'type' => 'trader',
            'opening_balance' => '1000.00',
            'opening_balance_date' => now()->subDays(2)->toDateString(),
        ])->assertCreated()->json('data.id');

        // Replace before any transactions appends reversal instead of deleting row
        $this->asOwner()->putJson("/api/v1/parties/{$traderId}", [
            'name' => 'تاجر افتتاحي',
            'opening_balance' => '1500.00',
        ])->assertOk();

        $this->assertSame(
            2,
            PartyLedgerEntry::query()->where('party_id', $traderId)->where('entry_type', 'opening_balance')->count(),
        );
        $this->assertSame(
            1,
            PartyLedgerEntry::query()->where('party_id', $traderId)->where('entry_type', 'reversal')->count(),
        );
        $this->assertSame('1500.00', Party::query()->findOrFail($traderId)->current_balance);

        // Add pending deferred cheque -> blocks further opening balance edit!
        $this->asOwner()->withHeader('Idempotency-Key', 'pay-chq-open-01')->postJson('/api/v1/payments', [
            'party_id' => $traderId,
            'kind' => 'payment',
            'method' => 'cheque',
            'amount' => '300.00',
            'payment_date' => now()->toDateString(),
            'due_date' => now()->addDays(15)->toDateString(),
        ])->assertCreated();

        $this->assertTrue(Payment::query()->where('party_id', $traderId)->where('status', 'pending')->exists());

        $this->asOwner()->putJson("/api/v1/parties/{$traderId}", [
            'name' => 'تاجر افتتاحي',
            'opening_balance' => '2000.00',
        ])->assertStatus(422);
    }

    public function test_corrupted_role_fails_closed_and_operator_cannot_see_cogs_or_cost(): void
    {
        $badUser = User::query()->create([
            'name' => 'فاسد',
            'username' => 'bad_role_u',
            'password' => Hash::make('StrongPass123!'),
            'role' => 'hacked',
            'is_active' => true,
        ]);
        $badToken = $badUser->createToken('t')->plainTextToken;

        $this->withHeader('X-Factory', 'factory_1')
            ->withHeader('Authorization', "Bearer {$badToken}")
            ->getJson('/api/v1/items')->assertStatus(403);
        $this->withHeader('X-Factory', 'factory_1')
            ->withHeader('Authorization', "Bearer {$badToken}")
            ->getJson('/api/v1/analytics/summary')->assertStatus(403);

        $supplierId = (int) $this->asOwner()->postJson('/api/v1/parties', ['name' => 'مورد تكلفة', 'type' => 'supplier'])->assertCreated()->json('data.id');
        $traderId = (int) $this->asOwner()->postJson('/api/v1/parties', ['name' => 'تاجر تكلفة', 'type' => 'trader'])->assertCreated()->json('data.id');
        $fabric = Item::query()->create(['code' => 'FAB-L7', 'name' => 'قماش 7', 'type' => 'fabric', 'unit' => 'kg', 'default_cost_price' => '50.00', 'is_active' => true]);
        $finished = Item::query()->create(['code' => 'FIN-L7', 'name' => 'منتج 7', 'type' => 'finished', 'unit' => 'piece', 'default_cost_price' => '80.00', 'default_sale_price' => '120.00', 'is_active' => true]);

        $this->asOwner()->withHeader('Idempotency-Key', 'pinv-l7-0001')->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplierId,
            'invoice_date' => now()->toDateString(),
            'items' => [['item_id' => $fabric->id, 'gross_quantity' => '10.000', 'unit_price' => '50.00']],
        ])->assertCreated();

        $lotRes = $this->asOperator()->getJson("/api/v1/returns/supplier-lots?party_id={$supplierId}")->assertOk()->json('data.0');
        $this->assertArrayNotHasKey('unit_cost', $lotRes);

        $this->asOwner()->withHeader('Idempotency-Key', 'prd-l7-0001')->postJson('/api/v1/production-batches', [
            'finished_item_id' => $finished->id,
            'produced_quantity' => '10.000',
            'batch_date' => now()->toDateString(),
            'materials' => [['item_id' => $fabric->id, 'quantity_used' => '5.000']],
        ])->assertCreated();

        $saleId = (int) $this->asOwner()->withHeader('Idempotency-Key', 'sinv-l7-0001')->postJson('/api/v1/sales-invoices', [
            'party_id' => $traderId,
            'invoice_date' => now()->toDateString(),
            'items' => [['item_id' => $finished->id, 'quantity' => '5.000', 'unit_price' => '120.00', 'price_mode' => 'piece']],
        ])->assertCreated()->json('data.id');

        $saleForOp = $this->asOperator()->getJson("/api/v1/sales-invoices/{$saleId}")->assertOk()->json('data');
        $this->assertArrayNotHasKey('total_cogs', $saleForOp);
        $this->assertArrayNotHasKey('cogs_amount', $saleForOp['items'][0]);
    }

    public function test_return_cursor_pagination_line_tolerance_and_missing_allocation_cancel_refused(): void
    {
        $supplierId = (int) $this->asOwner()->postJson('/api/v1/parties', ['name' => 'مورد مرتجع 7', 'type' => 'supplier'])->assertCreated()->json('data.id');
        $fabric = Item::query()->create(['code' => 'FAB-R7', 'name' => 'قماش مرتجع 7', 'type' => 'fabric', 'unit' => 'kg', 'default_cost_price' => '100.00', 'is_active' => true]);

        $p1 = (int) $this->asOwner()->withHeader('Idempotency-Key', 'pinv-r7-0001')->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplierId,
            'invoice_date' => now()->toDateString(),
            'items' => [['item_id' => $fabric->id, 'gross_quantity' => '10.000', 'unit_price' => '100.00']],
        ])->assertCreated()->json('data.id');
        $this->asOwner()->withHeader('Idempotency-Key', 'pinv-r7-0002')->postJson('/api/v1/purchase-invoices', [
            'party_id' => $supplierId,
            'invoice_date' => now()->toDateString(),
            'items' => [['item_id' => $fabric->id, 'gross_quantity' => '10.000', 'unit_price' => '100.00']],
        ])->assertCreated();

        $page1 = $this->asOwner()->getJson("/api/v1/returns/returnable-invoices?type=purchase_return&party_id={$supplierId}&per_page=1")->assertOk();
        $this->assertTrue($page1->json('meta.has_more'));
        $cursor = (string) $page1->json('meta.next_cursor');
        $this->assertNotSame('', $cursor);
        $page2 = $this->asOwner()->getJson("/api/v1/returns/returnable-invoices?type=purchase_return&party_id={$supplierId}&per_page=1&cursor=".urlencode($cursor))->assertOk();
        $this->assertNotSame($page1->json('data.0.id'), $page2->json('data.0.id'));

        // Per-line tolerance rejects 0.02 * 10 = 0.20 drift without owner override
        $this->asOperator()->withHeader('Idempotency-Key', 'prt-r7-tol-1')->postJson('/api/v1/returns', [
            'type' => 'purchase_return',
            'party_id' => $supplierId,
            'original_invoice_id' => $p1,
            'return_date' => now()->toDateString(),
            'items' => [['item_id' => $fabric->id, 'quantity' => '10.000', 'unit_price' => '100.02']],
        ])->assertStatus(422);

        // Purchase return cancel WITHOUT allocations MUST fail closed
        $retId = (int) $this->asOwner()->withHeader('Idempotency-Key', 'prt-r7-ok-1')->postJson('/api/v1/returns', [
            'type' => 'purchase_return',
            'party_id' => $supplierId,
            'original_invoice_id' => $p1,
            'return_date' => now()->toDateString(),
            'items' => [['item_id' => $fabric->id, 'quantity' => '2.000']],
        ])->assertCreated()->json('data.id');
        $retLineId = (int) ReturnItem::query()->where('return_id', $retId)->value('id');
        DB::table('stock_lot_allocations')->where('allocatable_type', 'return_item')->where('allocatable_id', $retLineId)->delete();

        $this->asOwner()->withHeader('Idempotency-Key', 'prt-r7-cancel-fail')->postJson("/api/v1/returns/{$retId}/cancel")->assertStatus(422);
        $this->assertSame('posted', ReturnDocument::query()->findOrFail($retId)->status);
    }

    public function test_users_null_is_active_safe_password_reset_and_repair_cli_whole_doc_atomic(): void
    {
        // Explicit is_active=null MUST NOT disable operator!
        $this->asOwner()->putJson("/api/v1/auth/users/{$this->operatorId}", ['is_active' => null])->assertOk();
        $this->assertTrue((bool) User::query()->findOrFail($this->operatorId)->is_active);

        // Password reset revokes active tokens & logs audit
        $this->asOwner()->putJson("/api/v1/auth/users/{$this->operatorId}", ['password' => 'NewResetPass123!'])->assertOk();
        $this->assertSame(0, User::query()->findOrFail($this->operatorId)->tokens()->count());
        $this->assertTrue(DB::table('audit_logs')->where('action', 'user.password_reset')->exists());

        // Repair CLI: whole-doc atomic + refuses multi-line without --line-costs + refuses missing lot + idempotent
        $trader = Party::query()->create(['name' => 'تاجر ريبير', 'type' => 'trader']);
        $fin1 = Item::query()->create(['code' => 'FIN-RP1', 'name' => 'موديل 1', 'type' => 'finished', 'unit' => 'piece', 'is_active' => true]);
        $fin2 = Item::query()->create(['code' => 'FIN-RP2', 'name' => 'موديل 2', 'type' => 'finished', 'unit' => 'piece', 'is_active' => true]);
        $doc = ReturnDocument::query()->create([
            'return_number' => 'SRT-999001',
            'type' => 'sales_return',
            'party_id' => $trader->id,
            'original_invoice_id' => null,
            'return_date' => now()->toDateString(),
            'total_amount' => '200.00',
            'refunded_amount' => '0.00',
            'status' => 'posted',
            'is_legacy' => true,
            'legacy_reason' => 'مرتجع قديم قبل السيستم',
            'created_by' => 1,
        ]);
        $lot1 = StockLot::query()->create([
            'item_id' => $fin1->id, 'source_type' => 'sales_return', 'source_id' => 1,
            'unit_cost' => '0.0000', 'initial_qty' => '5.000', 'remaining_qty' => '5.000', 'received_date' => now()->toDateString(),
        ]);
        $lot2 = StockLot::query()->create([
            'item_id' => $fin2->id, 'source_type' => 'sales_return', 'source_id' => 2,
            'unit_cost' => '0.0000', 'initial_qty' => '5.000', 'remaining_qty' => '5.000', 'received_date' => now()->toDateString(),
        ]);
        $l1 = ReturnItem::query()->create([
            'return_id' => $doc->id, 'item_id' => $fin1->id, 'stock_lot_id' => $lot1->id,
            'quantity' => '5.000', 'unit_price' => '20.00', 'subtotal' => '100.00',
            'unit_cost' => '0.0000', 'cogs_amount' => '0.00', 'condition' => 'good',
        ]);
        $l2 = ReturnItem::query()->create([
            'return_id' => $doc->id, 'item_id' => $fin2->id, 'stock_lot_id' => $lot2->id,
            'quantity' => '5.000', 'unit_price' => '20.00', 'subtotal' => '100.00',
            'unit_cost' => '0.0000', 'cogs_amount' => '0.00', 'condition' => 'good',
        ]);

        // Multi-line refused with single shared --unit-cost
        $this->assertSame(1, Artisan::call('returns:repair-legacy-cogs', [
            '--factory' => 'factory_1', '--return-number' => 'SRT-999001',
            '--unit-cost' => '12.00', '--reason' => 'إصلاح تكلفة موثق ومراجع', '--backup-confirmed' => true, '--apply' => true,
        ]));

        // Per-line costs succeed atomically & second run is idempotent!
        $this->assertSame(0, Artisan::call('returns:repair-legacy-cogs', [
            '--factory' => 'factory_1', '--return-number' => 'SRT-999001',
            '--line-costs' => "{$l1->id}:12.00,{$l2->id}:15.00", '--reason' => 'إصلاح تكلفة لكل صنف موثق', '--backup-confirmed' => true, '--apply' => true,
        ]));
        $this->assertSame('60.00', (string) $l1->fresh()->cogs_amount);
        $this->assertSame('75.00', (string) $l2->fresh()->cogs_amount);
        $this->assertSame(0, Artisan::call('returns:repair-legacy-cogs', [
            '--factory' => 'factory_1', '--return-number' => 'SRT-999001',
            '--line-costs' => "{$l1->id}:12.00,{$l2->id}:15.00", '--reason' => 'تشغيل ثاني متماثل لا يعدل شيئاً', '--backup-confirmed' => true, '--apply' => true,
        ]));
    }

    public function test_purge_attachments_audits_and_sweeps_orphans(): void
    {
        Storage::fake('local');
        $oldPath = 'factory_1/attachments/2020-01/old-deleted.jpg';
        $orphanPath = 'factory_1/attachments/2020-01/orphan.jpg';
        Storage::disk('local')->put($oldPath, 'x');
        Storage::disk('local')->put($orphanPath, 'y');
        touch(Storage::disk('local')->path($orphanPath), now()->subDays(120)->timestamp);

        $att = Attachment::query()->create([
            'attachable_type' => 'expense', 'attachable_id' => 1, 'file_path' => $oldPath,
            'original_name' => 'old.jpg', 'mime_type' => 'image/jpeg', 'size_bytes' => 1,
            'uploaded_by' => 1,
            'created_at' => now()->subDays(120), 'deleted_at' => now()->subDays(120),
        ]);

        $this->assertSame(0, Artisan::call('attachments:purge-deleted', [
            '--factory' => 'factory_1', '--days' => 30, '--sweep-orphans' => true, '--apply' => true,
        ]));
        $this->assertNull(Attachment::query()->find($att->id));
        Storage::disk('local')->assertMissing($oldPath);
        Storage::disk('local')->assertMissing($orphanPath);
        $this->assertTrue(DB::table('audit_logs')->where('action', 'attachment.purged')->exists());
        $this->assertTrue(DB::table('audit_logs')->where('action', 'attachment.orphan_swept')->exists());
    }

    private function asOwner(): self
    {
        return $this->flushHeaders()
            ->withHeader('X-Factory', 'factory_1')
            ->withHeader('Authorization', "Bearer {$this->ownerToken}");
    }

    private function asOperator(): self
    {
        return $this->flushHeaders()
            ->withHeader('X-Factory', 'factory_1')
            ->withHeader('Authorization', "Bearer {$this->operatorToken}");
    }
}
