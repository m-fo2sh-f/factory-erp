<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Str;

abstract class TestCase extends BaseTestCase
{
    /**
     * Automatically attaches a fresh Idempotency-Key header on mutating test calls
     * unless disabled explicitly to assert mandatory Idempotency-Key enforcement.
     */
    protected bool $autoIdempotencyKey = true;

    protected string $analyticsUnlockHeader = '';

    protected function unlockAnalytics(string $factory, string $token, string $password = '123456'): string
    {
        $res = $this->flushHeaders()
            ->withHeaders([
                'X-Factory' => $factory,
                'Authorization' => "Bearer {$token}",
            ])
            ->postJson('/api/v1/analytics/unlock', ['password' => $password]);
        $res->assertOk();

        return (string) $res->json('data.unlock_token');
    }

    public function call($method, $uri, $parameters = [], $cookies = [], $files = [], $server = [], $content = null)
    {
        if (
            $this->autoIdempotencyKey
            && strtoupper((string) $method) === 'POST'
            && ! isset($server['HTTP_IDEMPOTENCY_KEY'])
        ) {
            $server['HTTP_IDEMPOTENCY_KEY'] = 'test-'.Str::uuid()->toString();
        }
        if (
            $this->analyticsUnlockHeader !== ''
            && str_contains((string) $uri, '/api/v1/analytics/summary')
            && ! isset($server['HTTP_X_ANALYTICS_UNLOCK'])
        ) {
            $server['HTTP_X_ANALYTICS_UNLOCK'] = $this->analyticsUnlockHeader;
        }

        return parent::call($method, $uri, $parameters, $cookies, $files, $server, $content);
    }
}
