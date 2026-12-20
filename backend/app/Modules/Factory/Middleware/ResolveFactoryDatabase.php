<?php

declare(strict_types=1);

namespace App\Modules\Factory\Middleware;

use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Support\Http\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class ResolveFactoryDatabase
{
    public function __construct(
        private readonly FactoryRegistryInterface $registry,
        private readonly FactoryConnectionSwitcherInterface $switcher,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $headerName = (string) config('factories.header_name', 'X-Factory');
        $factoryKey = $request->header($headerName);

        if (! is_string($factoryKey) || ! $this->registry->isValidKey($factoryKey)) {
            return ApiResponse::error(
                'يرجى اختيار المصنع المطلوب أولاً',
                422,
                ['factory' => ['معرف المصنع غير موجود أو غير صحيح']],
            );
        }

        $this->switcher->useFactory($factoryKey);

        return $next($request);
    }
}
