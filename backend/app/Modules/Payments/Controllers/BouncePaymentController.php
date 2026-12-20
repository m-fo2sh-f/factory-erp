<?php

declare(strict_types=1);

namespace App\Modules\Payments\Controllers;

use App\Modules\Payments\Actions\ManagePaymentLifecycleAction;
use App\Modules\Payments\Models\Payment;
use App\Modules\Payments\Resources\PaymentResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class BouncePaymentController
{
    public function __invoke(Payment $payment, ManagePaymentLifecycleAction $action): JsonResponse
    {
        $bounced = $action->bounceCheque($payment->id);

        return ApiResponse::success(PaymentResource::make($bounced), 'تم تسجيل ارتداد الشيك');
    }
}
