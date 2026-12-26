<?php

declare(strict_types=1);

namespace App\Support\Http;

use App\Modules\Factory\Contracts\FactoryContextInterface;
use App\Support\Auth\RoleResolver;
use Carbon\Carbon;
use Closure;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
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
        $hash = $this->computeRequestHash($request);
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

            // Enforce expiry: expired rows cannot replay forever — delete via CAS and ask caller to retry cleanly
            if ($existing->expires_at !== null && now()->greaterThan(Carbon::parse((string) $existing->expires_at))) {
                $deleted = DB::table('idempotency_keys')
                    ->where('id', $existing->id)
                    ->where('expires_at', $existing->expires_at)
                    ->delete();
                if ($deleted === 1) {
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
                        return ApiResponse::error('تعارض مؤقت بعد انتهاء صلاحية المفتاح — أعد المحاولة بعد لحظة', 409);
                    }
                } else {
                    return ApiResponse::error('تعارض مؤقت في تجديد صلاحية المفتاح — أعد المحاولة بعد لحظة', 409);
                }
            }

            if (! $reserved) {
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
                    // Reclaim stale lock strictly via optimistic compare-and-swap on old lease_token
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
                    // Re-verify caller is still active & holds a valid role before replaying cached response!
                    $user = $request->user();
                    if ($user === null || ! (bool) ($user->is_active ?? false) || RoleResolver::forUserId($userId) === 'none') {
                        return ApiResponse::error('صلاحية الحساب تغيّرت أو تم تعطيله — لا يمكن إعادة عرض الاستجابة السابقة', 403);
                    }

                    return response((string) $existing->response_body, (int) $existing->response_status, [
                        'Content-Type' => 'application/json',
                        'X-Idempotent-Replay' => 'true',
                    ]);
                }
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

    /**
     * Computes a deterministic SHA-256 fingerprint covering BOTH raw body AND multipart form fields/files.
     */
    private function computeRequestHash(Request $request): string
    {
        $rawContent = (string) $request->getContent();
        $files = $request->allFiles();
        if ($files === [] && $rawContent !== '') {
            return hash('sha256', $rawContent);
        }

        $ctx = hash_init('sha256');
        hash_update($ctx, "raw:{$rawContent}\n");

        $inputs = $request->except(array_keys($files));
        $normalizedInputs = $this->normalizeRecursive($inputs);
        hash_update($ctx, 'inputs:'.json_encode($normalizedInputs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)."\n");

        $flatFiles = [];
        $this->flattenFiles($files, '', $flatFiles);
        ksort($flatFiles);
        foreach ($flatFiles as $key => $file) {
            $path = $file->getRealPath();
            $fileHash = ($path !== false && is_file($path)) ? (hash_file('sha256', $path) ?: 'unreadable') : 'missing';
            hash_update($ctx, "file:{$key}|{$file->getClientOriginalName()}|{$file->getSize()}|{$fileHash}\n");
        }

        return hash_final($ctx);
    }

    private function normalizeRecursive(mixed $value): mixed
    {
        if (! is_array($value)) {
            return is_scalar($value) || $value === null ? $value : (string) json_encode($value);
        }
        $isAssoc = array_keys($value) !== range(0, count($value) - 1);
        if ($isAssoc) {
            ksort($value);
        }
        foreach ($value as $k => $v) {
            $value[$k] = $this->normalizeRecursive($v);
        }

        return $value;
    }

    /**
     * @param  array<array-key, mixed>  $files
     * @param  array<string, UploadedFile>  $out
     */
    private function flattenFiles(array $files, string $prefix, array &$out): void
    {
        foreach ($files as $k => $v) {
            $key = $prefix === '' ? (string) $k : "{$prefix}.{$k}";
            if ($v instanceof UploadedFile) {
                $out[$key] = $v;
            } elseif (is_array($v)) {
                $this->flattenFiles($v, $key, $out);
            }
        }
    }
}
