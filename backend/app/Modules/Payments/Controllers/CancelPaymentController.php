<?php

declare(strict_types=1);

namespace App\Modules\Payments\Controllers;

use App\Modules\Payments\Actions\ManagePaymentLifecycleAction;
use App\Modules\Payments\Models\Payment;
use App\Modules\Payments\Resources\PaymentResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CancelPaymentController
{
    public function __invoke(Request $request, Payment $payment, ManagePaymentLifecycleAction $action): JsonResponse
    {
        $cancelled = $action->cancelPayment($payment->id, (int) $request->user()?->id);

        return ApiResponse::success(PaymentResource::make($cancelled), 'تم إلغاء السند وعكس أثره بنجاح');
    }
}
