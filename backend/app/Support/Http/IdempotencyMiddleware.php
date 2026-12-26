<?php

declare(strict_types=1);

namespace App\Support\Http;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final class IdempotencyMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        $rawKey = $request->header('Idempotency-Key');
        if (! is_string($rawKey) || trim($rawKey) === '') {
            return $next($request);
        }

        $key = mb_substr(trim($rawKey), 0, 128);
        $method = strtoupper($request->method());
        $path = mb_substr('/'.ltrim($request->path(), '/'), 0, 190);
        $hash = hash('sha256', (string) $request->getContent());

        $existing = DB::table('idempotency_keys')
            ->where('idempotency_key', $key)
            ->where('method', $method)
            ->where('path', $path)
            ->first();

        if ($existing !== null) {
            if (! hash_equals((string) $existing->request_hash, $hash)) {
                return ApiResponse::error(
                    'مفتاح منع التكرار مستخدم مسبقاً مع بيانات مختلفة — أعد فتح النموذج وحاول مرة أخرى',
                    409,
                );
            }

            return response((string) $existing->response_body, (int) $existing->response_status, [
                'Content-Type' => 'application/json',
                'X-Idempotent-Replay' => 'true',
            ]);
        }

        /** @var Response $response */
        $response = $next($request);
        $status = $response->getStatusCode();

        // Only cache deterministic success responses (2xx)
        if ($status >= 200 && $status < 300) {
            DB::table('idempotency_keys')->insertOrIgnore([
                'idempotency_key' => $key,
                'method' => $method,
                'path' => $path,
                'request_hash' => $hash,
                'response_status' => $status,
                'response_body' => (string) $response->getContent(),
                'created_at' => now(),
                'expires_at' => now()->addDays(7),
            ]);
        }

        return $response;
    }
}
