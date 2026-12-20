<?php

declare(strict_types=1);

namespace App\Modules\Payments\Controllers;

use App\Modules\Payments\Actions\CreatePaymentAction;
use App\Modules\Payments\Requests\StorePaymentRequest;
use App\Modules\Payments\Resources\PaymentResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;

final class StorePaymentController
{
    public function __invoke(StorePaymentRequest $request, CreatePaymentAction $action): JsonResponse
    {
        $payment = $action->execute($request->validated(), (int) $request->user()?->id);
        $message = $payment->status === 'pending'
            ? 'تم تسجيل الشيك الآجل للمتابعة — لن يؤثر على الرصيد إلا بعد تأكيد تحصيله'
            : 'تم تسجيل الدفعة وتحديث الحساب بنجاح';

        return ApiResponse::created(PaymentResource::make($payment), $message);
    }
}
