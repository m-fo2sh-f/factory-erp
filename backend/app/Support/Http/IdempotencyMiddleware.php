<?php

declare(strict_types=1);

namespace App\Support\Http;

use App\Modules\Factory\Contracts\FactoryContextInterface;
use Closure;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

final class IdempotencyMiddleware
{
    private const int IN_PROGRESS_STALE_SECONDS = 600;

    public function __construct(
        private readonly FactoryContextInterface $factoryContext,
    ) {}

    public function handle(Request $request, Closure $next, string $mode = 'required'): Response
    {
        $rawKey = $request->header('Idempotency-Key');
        $trimmedKey = is_string($rawKey) ? trim($rawKey) : '';

        if ($trimmedKey === '') {
            if ($mode === 'required') {
                return ApiResponse::error(
                    'مفتاح منع التكرار (Idempotency-Key) إلزامي لهذه العملية لضمان عدم تسجيل الحركة مرتين',
                    422,
                );
            }

            return $next($request);
        }

        if (mb_strlen($trimmedKey) < 8 || mb_strlen($trimmedKey) > 128) {
            return ApiResponse::error(
                'صيغة مفتاح منع التكرار (Idempotency-Key) غير صالحة (8 إلى 128 حرفاً)',
                422,
            );
        }

        $factoryKey = $this->factoryContext->key();
        $userId = $request->user()?->id !== null ? (int) $request->user()->id : 0;
        $method = strtoupper($request->method());
        $path = mb_substr('/'.ltrim($request->path(), '/'), 0, 190);
        $hash = hash('sha256', (string) $request->getContent());
        $leaseToken = Str::uuid()->toString();

        // 1. Atomic lease reservation BEFORE running the financial transaction
        $reserved = false;
        try {
            DB::table('idempotency_keys')->insert([
                'factory_key' => $factoryKey,
                'user_id' => $userId,
                'idempotency_key' => $trimmedKey,
                'method' => $method,
                'path' => $path,
                'request_hash' => $hash,
                'status' => 'in_progress',
                'locked_at' => now(),
                'lease_token' => $leaseToken,
                'response_status' => 0,
                'response_body' => '',
                'created_at' => now(),
                'expires_at' => now()->addDays(7),
            ]);
            $reserved = true;
        } catch (QueryException) {
            $existing = DB::table('idempotency_keys')
                ->where('factory_key', $factoryKey)
                ->where('user_id', $userId)
                ->where('idempotency_key', $trimmedKey)
                ->where('method', $method)
                ->where('path', $path)
                ->first();

            if ($existing === null) {
                return ApiResponse::error('تعارض مؤقت في حجز الطلب — أعد المحاولة بعد لحظة', 409);
            }

            if (! hash_equals((string) $existing->request_hash, $hash)) {
                return ApiResponse::error(
                    'مفتاح منع التكرار مستخدم مسبقاً مع بيانات مختلفة — أعد فتح النموذج وحاول مرة أخرى',
                    409,
                );
            }

            if ((string) $existing->status === 'in_progress') {
                $lockedAt = $existing->locked_at !== null ? strtotime((string) $existing->locked_at) : time();
                if ((time() - (int) $lockedAt) < self::IN_PROGRESS_STALE_SECONDS) {
                    return ApiResponse::error(
                        'الطلب قيد التنفيذ حالياً — يرجى الانتظار لحظة وعدم تكرار الضغط',
                        409,
                    );
                }
                // Reclaim stale lock strictly via optimistic compare-and-swap on old locked_at/lease_token
                $updated = DB::table('idempotency_keys')
                    ->where('id', $existing->id)
                    ->where('status', 'in_progress')
                    ->where('lease_token', $existing->lease_token)
                    ->update(['locked_at' => now(), 'lease_token' => $leaseToken]);
                if ($updated === 1) {
                    $reserved = true;
                } else {
                    return ApiResponse::error('الطلب قيد التنفيذ حالياً', 409);
                }
            } else {
                return response((string) $existing->response_body, (int) $existing->response_status, [
                    'Content-Type' => 'application/json',
                    'X-Idempotent-Replay' => 'true',
                ]);
            }
        }

        if (! $reserved) {
            return ApiResponse::error('تعذر حجز الطلب لمنع التكرار', 409);
        }

        // 2. Wrap handler execution + 'completed' transition in ONE atomic DB transaction!
        // A crash between handler write and completed mark rolls back BOTH — zero duplicate risk!
        try {
            /** @var Response $response */
            $response = DB::transaction(static function () use ($request, $next, $factoryKey, $userId, $trimmedKey, $method, $path, $leaseToken): Response {
                /** @var Response $inner */
                $inner = $next($request);
                $status = $inner->getStatusCode();

                if ($status >= 200 && $status < 300) {
                    $marked = DB::table('idempotency_keys')
                        ->where('factory_key', $factoryKey)
                        ->where('user_id', $userId)
                        ->where('idempotency_key', $trimmedKey)
                        ->where('method', $method)
                        ->where('path', $path)
                        ->where('status', 'in_progress')
                        ->where('lease_token', $leaseToken)
                        ->update([
                            'status' => 'completed',
                            'response_status' => $status,
                            'response_body' => (string) $inner->getContent(),
                            'locked_at' => null,
                        ]);

                    if ($marked !== 1) {
                        throw new \RuntimeException('انتهت مهلة قفل منع التكرار أثناء التنفيذ — تم التراجع عن العملية لحمايتك من التكرار');
                    }
                }

                return $inner;
            });
        } catch (Throwable $e) {
            // Release ONLY our own lease so we never clobber a newer worker's completed entry
            DB::table('idempotency_keys')
                ->where('factory_key', $factoryKey)
                ->where('user_id', $userId)
                ->where('idempotency_key', $trimmedKey)
                ->where('method', $method)
                ->where('path', $path)
                ->where('status', 'in_progress')
                ->where('lease_token', $leaseToken)
                ->delete();
            throw $e;
        }

        $status = $response->getStatusCode();
        if ($status < 200 || $status >= 300) {
            DB::table('idempotency_keys')
                ->where('factory_key', $factoryKey)
                ->where('user_id', $userId)
                ->where('idempotency_key', $trimmedKey)
                ->where('method', $method)
                ->where('path', $path)
                ->where('status', 'in_progress')
                ->where('lease_token', $leaseToken)
                ->delete();
        }

        return $response;
    }
}
