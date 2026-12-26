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

    public function call($method, $uri, $parameters = [], $cookies = [], $files = [], $server = [], $content = null)
    {
        if (
            $this->autoIdempotencyKey
            && strtoupper((string) $method) === 'POST'
            && ! isset($server['HTTP_IDEMPOTENCY_KEY'])
        ) {
            $server['HTTP_IDEMPOTENCY_KEY'] = 'test-'.Str::uuid()->toString();
        }

        return parent::call($method, $uri, $parameters, $cookies, $files, $server, $content);
    }
}
