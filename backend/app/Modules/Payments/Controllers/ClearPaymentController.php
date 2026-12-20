<?php

declare(strict_types=1);

namespace App\Modules\Payments\Controllers;

use App\Modules\Payments\Actions\ManagePaymentLifecycleAction;
use App\Modules\Payments\Models\Payment;
use App\Modules\Payments\Resources\PaymentResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ClearPaymentController
{
    public function __invoke(Request $request, Payment $payment, ManagePaymentLifecycleAction $action): JsonResponse
    {
        $cleared = $action->clearCheque($payment->id, (int) $request->user()?->id);

        return ApiResponse::success(PaymentResource::make($cleared), 'تم تأكيد تحصيل الشيك وتحديث الحساب بنجاح');
    }
}
