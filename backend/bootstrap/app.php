<?php

use App\Modules\Factory\Middleware\ResolveFactoryDatabase;
use App\Support\Http\ApiResponse;
use App\Support\Http\IdempotencyMiddleware;
use App\Support\Http\RequireRoleMiddleware;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\MethodNotAllowedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

$isApiRequest = static fn (Request $request): bool => $request->is('api/*') || $request->expectsJson();

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'factory.db' => ResolveFactoryDatabase::class,
            'idempotent' => IdempotencyMiddleware::class,
            'role' => RequireRoleMiddleware::class,
        ]);

        $middleware->prependToPriorityList(
            AuthenticatesRequests::class,
            ResolveFactoryDatabase::class,
        );
    })
    ->withExceptions(function (Exceptions $exceptions) use ($isApiRequest): void {
        $exceptions->shouldRenderJsonWhen($isApiRequest);

        $exceptions->render(function (AuthenticationException $e, Request $request) use ($isApiRequest) {
            return $isApiRequest($request)
                ? ApiResponse::error('انتهت جلسة الدخول، يرجى تسجيل الدخول مرة أخرى', 401)
                : null;
        });

        $exceptions->render(function (ValidationException $e, Request $request) use ($isApiRequest) {
            if (! $isApiRequest($request)) {
                return null;
            }

            /** @var array<string, array<int, string>> $errors */
            $errors = $e->errors();
            $firstMessage = collect($errors)->flatten()->first() ?? 'البيانات المدخلة غير صحيحة';

            return ApiResponse::error((string) $firstMessage, 422, $errors);
        });

        $exceptions->render(function (ModelNotFoundException|NotFoundHttpException $e, Request $request) use ($isApiRequest) {
            return $isApiRequest($request)
                ? ApiResponse::error('العنصر المطلوب غير موجود', 404)
                : null;
        });

        $exceptions->render(function (MethodNotAllowedHttpException $e, Request $request) use ($isApiRequest) {
            return $isApiRequest($request)
                ? ApiResponse::error('طريقة الطلب غير مدعومة لهذا المسار', 405)
                : null;
        });

        $exceptions->render(function (ThrottleRequestsException $e, Request $request) use ($isApiRequest) {
            return $isApiRequest($request)
                ? ApiResponse::error('تم تجاوز عدد المحاولات المسموح بها، يرجى الانتظار دقيقة والمحاولة مجدداً', 429)
                : null;
        });

        $exceptions->render(function (HttpExceptionInterface $e, Request $request) use ($isApiRequest) {
            if (! $isApiRequest($request)) {
                return null;
            }

            $status = $e->getStatusCode();
            $message = match ($status) {
                403 => 'ليس لديك صلاحية لتنفيذ هذا الإجراء',
                409 => 'تعارض في البيانات المطلوبة، يرجى تحديث الصفحة والمحاولة مجدداً',
                default => 'تعذر تنفيذ الطلب، يرجى المحاولة مرة أخرى',
            };

            return ApiResponse::error($message, $status);
        });

        $exceptions->render(function (Throwable $e, Request $request) use ($isApiRequest) {
            return $isApiRequest($request)
                ? ApiResponse::error('حدث خطأ داخلي في النظام، يرجى المحاولة مرة أخرى', 500)
                : null;
        });
    })->create();
