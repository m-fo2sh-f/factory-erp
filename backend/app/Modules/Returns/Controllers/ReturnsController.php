<?php

declare(strict_types=1);

namespace App\Modules\Returns\Controllers;

use App\Modules\Returns\Actions\CancelReturnAction;
use App\Modules\Returns\Actions\CreateReturnAction;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Returns\Requests\StoreReturnRequest;
use App\Support\Http\ApiResponse;
use App\Support\Math\DecimalMath;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReturnsController
{
    public function index(Request $request): JsonResponse
    {
        $query = ReturnDocument::query()
            ->with(['party:id,name,type', 'items.item:id,code,name,unit'])
            ->orderByDesc('return_date')
            ->orderByDesc('id');

        $type = $request->query('type');
        if (is_string($type) && in_array($type, ['sales_return', 'purchase_return'], true)) {
            $query->where('type', $type);
        }

        $perPage = min(max((int) $request->query('per_page', 25), 1), 100);
        $paginator = $query->paginate($perPage);

        $data = collect($paginator->items())->map(static fn (ReturnDocument $doc): array => [
            'id' => $doc->id,
            'return_number' => $doc->return_number,
            'type' => $doc->type,
            'party_id' => $doc->party_id,
            'party_name' => $doc->party->name,
            'return_date' => $doc->return_date->format('Y-m-d'),
            'total_amount' => DecimalMath::money((string) $doc->total_amount),
            'refunded_amount' => DecimalMath::money((string) $doc->refunded_amount),
            'status' => $doc->status,
            'notes' => $doc->notes,
            'items' => $doc->items->map(static fn ($line): array => [
                'id' => $line->id,
                'item_id' => $line->item_id,
                'item_name' => $line->item->name,
                'item_unit' => $line->item->unit,
                'quantity' => DecimalMath::qty((string) $line->quantity),
                'unit_price' => DecimalMath::money((string) $line->unit_price),
                'subtotal' => DecimalMath::money((string) $line->subtotal),
                'condition' => $line->condition,
            ])->values()->all(),
        ])->all();

        return ApiResponse::paginated($paginator, $data);
    }

    public function store(StoreReturnRequest $request, CreateReturnAction $action): JsonResponse
    {
        $doc = $action->execute($request->validated(), (int) $request->user()?->id);

        return ApiResponse::created([
            'id' => $doc->id,
            'return_number' => $doc->return_number,
            'type' => $doc->type,
            'party_name' => $doc->party->name,
            'total_amount' => DecimalMath::money((string) $doc->total_amount),
            'refunded_amount' => DecimalMath::money((string) $doc->refunded_amount),
            'status' => $doc->status,
        ], 'تم تسجيل فاتورة المرتجع وتحديث المخزن والحساب بنجاح');
    }

    public function cancel(Request $request, ReturnDocument $return, CancelReturnAction $action): JsonResponse
    {
        $cancelled = $action->execute($return->id, (int) $request->user()?->id);

        return ApiResponse::success([
            'id' => $cancelled->id,
            'return_number' => $cancelled->return_number,
            'status' => $cancelled->status,
        ], 'تم إلغاء المرتجع وعكس أثره على المخزن والحساب');
    }
}
