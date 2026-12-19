<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Modules\Auth\Models\User;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\UsesMultiFactoryDatabases;
use Tests\TestCase;

class AuthAndMultiDbTest extends TestCase
{
    use UsesMultiFactoryDatabases;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpMultiFactories();
    }

    public function test_lists_both_factories_publicly_and_falls_back_gracefully_if_unmigrated(): void
    {
        $this->getJson('/api/v1/factories')
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.key', 'factory_1')
            ->assertJsonPath('data.0.name', 'مصنع الطنطاوي 1')
            ->assertJsonPath('data.1.key', 'factory_2')
            ->assertJsonPath('data.1.name', 'مصنع الطنطاوي 2');

        DB::connection('factory_2')->getSchemaBuilder()->drop('factory_settings');

        $this->getJson('/api/v1/factories')
            ->assertOk()
            ->assertJsonPath('data.1.key', 'factory_2')
            ->assertJsonPath('data.1.name', 'مصنع الطنطاوي 2');
    }

    public function test_rejects_requests_without_valid_factory_header_even_with_valid_token(): void
    {
        $login = $this->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => '123456',
            ])->assertOk();

        $token = (string) $login->json('data.token');

        $this->flushHeaders()
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => '123456',
            ])->assertStatus(422)
            ->assertJsonPath('success', false)
            ->assertJsonStructure(['success', 'message', 'errors']);

        $this->flushHeaders()
            ->withHeaders([
                'Authorization' => "Bearer {$token}",
            ])->getJson('/api/v1/auth/me')
            ->assertStatus(422)
            ->assertJsonPath('success', false);

        $this->withHeaders([
            'X-Factory' => 'factory_999',
            'Authorization' => "Bearer {$token}",
        ])->getJson('/api/v1/settings')
            ->assertStatus(422)
            ->assertJsonPath('success', false);
    }

    public function test_rejects_unauthenticated_and_forged_tokens_with_401(): void
    {
        $this->withHeader('X-Factory', 'factory_1')
            ->getJson('/api/v1/auth/me')
            ->assertStatus(401)
            ->assertJsonPath('success', false);

        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => 'Bearer 1|forged-token-value',
        ])->getJson('/api/v1/settings')
            ->assertStatus(401)
            ->assertJsonPath('success', false);
    }

    public function test_enforces_bidirectional_token_and_settings_isolation_even_with_matching_token_ids(): void
    {
        $login1 = $this->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => '123456',
                'device_name' => 'laptop-1',
            ])->assertOk();

        $login2 = $this->withHeader('X-Factory', 'factory_2')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => '123456',
                'device_name' => 'laptop-2',
            ])->assertOk();

        $tokenFactory1 = (string) $login1->json('data.token');
        $tokenFactory2 = (string) $login2->json('data.token');

        // Both tokens have id=1 in their respective DBs; confirm cross-factory access fails in BOTH directions across all protected endpoints.
        foreach ([
            ['GET', '/api/v1/auth/me'],
            ['GET', '/api/v1/settings'],
            ['PUT', '/api/v1/settings'],
            ['PUT', '/api/v1/settings/password'],
            ['POST', '/api/v1/auth/logout'],
        ] as [$method, $uri]) {
            $this->withHeaders([
                'X-Factory' => 'factory_2',
                'Authorization' => "Bearer {$tokenFactory1}",
            ])->json($method, $uri)->assertStatus(401)->assertJsonPath('success', false);

            $this->withHeaders([
                'X-Factory' => 'factory_1',
                'Authorization' => "Bearer {$tokenFactory2}",
            ])->json($method, $uri)->assertStatus(401)->assertJsonPath('success', false);
        }

        // Update settings in factory_1 including edge value '0' and empty optional string
        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$tokenFactory1}",
        ])->putJson('/api/v1/settings', [
            'factory_name' => 'مصنع الطنطاوي للملابس الداخلية',
            'subtitle' => '0',
            'phones' => '01030057511 - 01006689007',
            'address' => '   ',
            'invoice_footer_notes' => 'البضاعة المباعة ترد خلال 14 يوماً بحالتها',
        ])->assertOk()
            ->assertJsonPath('data.factory_name', 'مصنع الطنطاوي للملابس الداخلية')
            ->assertJsonPath('data.subtitle', '0')
            ->assertJsonPath('data.address', null);

        // Factory 2 settings remain untouched
        $this->withHeaders([
            'X-Factory' => 'factory_2',
            'Authorization' => "Bearer {$tokenFactory2}",
        ])->getJson('/api/v1/settings')
            ->assertOk()
            ->assertJsonPath('data.factory_name', 'مصنع الطنطاوي 2');

        $this->getJson('/api/v1/factories')
            ->assertOk()
            ->assertJsonPath('data.0.name', 'مصنع الطنطاوي للملابس الداخلية')
            ->assertJsonPath('data.1.name', 'مصنع الطنطاوي 2');
    }

    public function test_supports_multi_device_sessions_password_rotation_and_logout(): void
    {
        $laptopToken = (string) $this->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => '123456',
                'device_name' => 'owner-laptop',
            ])->assertOk()->json('data.token');

        $mobileToken = (string) $this->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => '123456',
                'device_name' => 'owner-phone',
            ])->assertOk()->json('data.token');

        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$laptopToken}",
        ])->getJson('/api/v1/auth/me')->assertOk();

        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$mobileToken}",
        ])->getJson('/api/v1/auth/me')->assertOk();

        // Wrong current password rejected
        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$laptopToken}",
        ])->putJson('/api/v1/settings/password', [
            'current_password' => 'wrong-pass',
            'password' => 'newpass123',
            'password_confirmation' => 'newpass123',
        ])->assertStatus(422)
            ->assertJsonPath('errors.current_password.0', 'كلمة المرور الحالية غير صحيحة');

        // Changing password keeps laptop token, revokes mobile token, and allows login with new password
        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$laptopToken}",
        ])->putJson('/api/v1/settings/password', [
            'current_password' => '123456',
            'password' => 'newpass123',
            'password_confirmation' => 'newpass123',
        ])->assertOk();

        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$laptopToken}",
        ])->getJson('/api/v1/auth/me')->assertOk();

        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$mobileToken}",
        ])->getJson('/api/v1/auth/me')->assertStatus(401);

        $this->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => '123456',
            ])->assertStatus(422);

        $this->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => 'newpass123',
            ])->assertOk();

        // Factory 2 password untouched
        $this->withHeader('X-Factory', 'factory_2')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => '123456',
            ])->assertOk();

        // Logout invalidates token
        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$laptopToken}",
        ])->postJson('/api/v1/auth/logout')->assertOk();

        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$laptopToken}",
        ])->getJson('/api/v1/auth/me')->assertStatus(401);
    }

    public function test_blocks_inactive_user_on_login_and_revokes_existing_session_immediately(): void
    {
        $token = (string) $this->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => '123456',
            ])->assertOk()->json('data.token');

        /** @var FactoryConnectionSwitcherInterface $switcher */
        $switcher = $this->app->make(FactoryConnectionSwitcherInterface::class);
        $switcher->useFactory('factory_1');
        User::query()->where('username', 'admin')->update(['is_active' => false]);

        // Existing active token must fail immediately
        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$token}",
        ])->getJson('/api/v1/auth/me')
            ->assertStatus(401)
            ->assertJsonPath('success', false);

        // Login also blocked
        $this->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => '123456',
            ])->assertStatus(422)
            ->assertJsonPath('message', 'هذا الحساب موقوف حالياً');
    }

    public function test_returns_arabic_validation_and_uniform_error_envelopes(): void
    {
        $token = (string) $this->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => '123456',
            ])->assertOk()->json('data.token');

        // Whitespace-only factory_name and invalid string types
        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$token}",
        ])->putJson('/api/v1/settings', [
            'factory_name' => '   ',
            'subtitle' => str_repeat('أ', 151),
        ])->assertStatus(422)
            ->assertJsonPath('success', false)
            ->assertJsonPath('errors.factory_name.0', 'يرجى إدخال اسم المصنع')
            ->assertJsonPath('errors.subtitle.0', 'الوصف الفرعي يجب ألا يتجاوز 150 حرفاً');

        // Short / unconfirmed password
        $this->withHeaders([
            'X-Factory' => 'factory_1',
            'Authorization' => "Bearer {$token}",
        ])->putJson('/api/v1/settings/password', [
            'current_password' => '123456',
            'password' => '123',
            'password_confirmation' => '456',
        ])->assertStatus(422)
            ->assertJsonPath('success', false)
            ->assertJsonStructure(['success', 'message', 'errors' => ['password']]);

        // 404 uniform envelope
        $this->withHeader('X-Factory', 'factory_1')
            ->getJson('/api/v1/non-existent-route')
            ->assertStatus(404)
            ->assertJsonPath('success', false)
            ->assertJsonPath('message', 'العنصر المطلوب غير موجود');

        // 405 uniform envelope
        $this->withHeader('X-Factory', 'factory_1')
            ->getJson('/api/v1/auth/login')
            ->assertStatus(405)
            ->assertJsonPath('success', false)
            ->assertJsonPath('message', 'طريقة الطلب غير مدعومة لهذا المسار');
    }

    public function test_throttles_repeated_failed_login_attempts(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->withHeader('X-Factory', 'factory_1')
                ->postJson('/api/v1/auth/login', [
                    'username' => 'admin',
                    'password' => 'wrong',
                ])->assertStatus(422);
        }

        $this->withHeader('X-Factory', 'factory_1')
            ->postJson('/api/v1/auth/login', [
                'username' => 'admin',
                'password' => 'wrong',
            ])->assertStatus(429)
            ->assertJsonPath('success', false)
            ->assertJsonPath('message', 'تم تجاوز عدد المحاولات المسموح بها، يرجى الانتظار دقيقة والمحاولة مجدداً');
    }
}
