<?php

declare(strict_types=1);

namespace App\Modules\Parties\Controllers;

use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Resources\PartyResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class ShowPartyController
{
    public function __invoke(Party $party): JsonResponse
    {
        return ApiResponse::success(PartyResource::make($party));
    }
}
