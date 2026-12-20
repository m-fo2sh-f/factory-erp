<?php

declare(strict_types=1);

namespace App\Modules\Parties\Controllers;

use App\Modules\Auth\Models\User;
use App\Modules\Parties\Actions\CreatePartyAction;
use App\Modules\Parties\Requests\StorePartyRequest;
use App\Modules\Parties\Resources\PartyResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class StorePartyController
{
    public function __construct(
        private readonly CreatePartyAction $action,
    ) {}

    public function __invoke(StorePartyRequest $request): JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user();
        $party = $this->action->execute($request->validated(), $user?->id);

        return ApiResponse::created(
            PartyResource::make($party),
            'تم إضافة الحساب بنجاح',
        );
    }
}
