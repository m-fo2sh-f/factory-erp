<?php

declare(strict_types=1);

namespace App\Modules\Payments\Controllers;

use App\Modules\Payments\Models\Payment;
use App\Modules\Payments\Resources\PaymentResource;
use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListPaymentsController
{
    public function __invoke(Request $request): JsonResponse
    {
        $query = Payment::query()
            ->with('party:id,name,type')
            ->orderByDesc('payment_date')
            ->orderByDesc('id');

        if ($request->query('party_id')) {
            $query->where('party_id', (int) $request->query('party_id'));
        }
        $status = $request->query('status');
        if (is_string($status) && in_array($status, ['cleared', 'pending', 'bounced', 'cancelled'], true)) {
            $query->where('status', $status);
        }
        $method = $request->query('method');
        if (is_string($method) && in_array($method, ['cash', 'bank', 'instapay', 'cheque', 'discount'], true)) {
            $query->where('method', $method);
        }

        $perPage = min(max((int) $request->query('per_page', 30), 1), 100);
        $paginator = $query->paginate($perPage);

        return ApiResponse::paginated($paginator, PaymentResource::collection($paginator->items()));
    }
}
