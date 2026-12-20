<?php

declare(strict_types=1);

namespace App\Modules\Parties\Controllers;

use App\Modules\Auth\Models\User;
use App\Modules\Parties\Actions\UpdatePartyAction;
use App\Modules\Parties\Models\Party;
use App\Modules\Parties\Requests\UpdatePartyRequest;
use App\Modules\Parties\Resources\PartyResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class UpdatePartyController
{
    public function __construct(
        private readonly UpdatePartyAction $action,
    ) {}

    public function __invoke(UpdatePartyRequest $request, Party $party): JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user();
        $updated = $this->action->execute($party, $request->validated(), $user?->id);

        return ApiResponse::success(
            PartyResource::make($updated),
            'تم تحديث بيانات الحساب بنجاح',
        );
    }
}
