<?php

declare(strict_types=1);

namespace App\Modules\Auth\Actions;

use App\Modules\Auth\Models\User;
use App\Modules\Auth\Resources\UserResource;
use App\Modules\Factory\Contracts\FactoryContextInterface;
use App\Modules\Settings\Contracts\FactorySettingsProviderInterface;
use App\Modules\Settings\Resources\FactorySettingResource;

final class BuildAuthSessionAction
{
    public function __construct(
        private readonly FactoryContextInterface $factoryContext,
        private readonly FactorySettingsProviderInterface $settingsProvider,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function execute(User $user, ?string $token = null): array
    {
        $payload = [
            'factory' => (string) $this->factoryContext->key(),
            'user' => UserResource::make($user),
            'settings' => FactorySettingResource::make($this->settingsProvider->getOrCreateCurrent()),
        ];

        if ($token !== null) {
            $payload['token'] = $token;
        }

        return $payload;
    }
}
