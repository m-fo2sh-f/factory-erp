<?php

declare(strict_types=1);

namespace App\Modules\Parties\Controllers;

use App\Modules\Parties\Contracts\PartyLastPriceResolverInterface;
use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Requests\LastPartyPriceRequest;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class LastPartyPriceController
{
    public function __construct(
        private readonly PartyLastPriceResolverInterface $resolver,
    ) {}

    public function __invoke(LastPartyPriceRequest $request, Party $party): JsonResponse
    {
        $resolved = $this->resolver->resolve(
            $party->id,
            (int) $request->validated('item_id'),
        );

        return ApiResponse::success($resolved);
    }
}
