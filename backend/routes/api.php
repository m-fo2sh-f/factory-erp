<?php

use App\Modules\Auth\Controllers\LoginController;
use App\Modules\Auth\Controllers\LogoutController;
use App\Modules\Auth\Controllers\MeController;
use App\Modules\Auth\Controllers\UpdatePasswordController;
use App\Modules\Factory\Controllers\FactoryListController;
use App\Modules\Settings\Controllers\ShowSettingsController;
use App\Modules\Settings\Controllers\UpdateSettingsController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::get('/factories', FactoryListController::class);

    Route::middleware('factory.db')->group(function (): void {
        Route::post('/auth/login', LoginController::class)
            ->middleware('throttle:10,1');

        Route::middleware('auth:sanctum')->group(function (): void {
            Route::post('/auth/logout', LogoutController::class);
            Route::get('/auth/me', MeController::class);

            Route::get('/settings', ShowSettingsController::class);
            Route::put('/settings', UpdateSettingsController::class);
            Route::put('/settings/password', UpdatePasswordController::class);
        });
    });
});
