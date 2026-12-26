<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Catalog\Models\Item;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

final class Loop3CatalogFilterTest extends TestCase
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
    }

    public function test_items_exclude_type_filters_out_finished_products_for_server_side_search(): void
    {
        app(FactoryConnectionSwitcherInterface::class)->useFactory('factory_1');

        Item::query()->create(['code' => 'FAB-L3-1', 'name' => 'ميلتون قطن ل3', 'type' => 'fabric', 'unit' => 'kg', 'pieces_per_unit' => 1, 'is_active' => true]);
        Item::query()->create(['code' => 'SUP-L3-1', 'name' => 'كيس وسط ل3', 'type' => 'supply', 'unit' => 'piece', 'pieces_per_unit' => 1, 'is_active' => true]);
        Item::query()->create(['code' => 'FIN-L3-1', 'name' => 'عباية تامة ل3', 'type' => 'finished', 'unit' => 'piece', 'pieces_per_unit' => 1, 'is_active' => true]);

        $res = $this->flushHeaders()
            ->withHeader('X-Factory', 'factory_1')
            ->withToken($this->token1)
            ->getJson('/api/v1/items?exclude_type=finished&search=ل3&active_only=1&per_page=25')
            ->assertOk();

        $types = collect($res->json('data'))->pluck('type')->unique()->sort()->values()->all();
        $this->assertSame(['fabric', 'supply'], $types);
        $this->assertCount(2, $res->json('data'));
    }
}
