<?php

declare(strict_types=1);

namespace App\Modules\Returns\Controllers;

use App\Modules\Inventory\Models\StockLot;
use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Returns\Actions\CancelReturnAction;
use App\Modules\Returns\Actions\CreateReturnAction;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Returns\Models\ReturnItem;
use App\Modules\Returns\Requests\StoreReturnRequest;
use App\Modules\Sales\Models\SalesInvoice;
use App\Support\Db\SqlLikeEscaper;
use App\Support\Http\ApiResponse;
use App\Support\Math\DecimalMath;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReturnsController
{
    public function index(Request $request): JsonResponse
    {
        $isOwner = $request->user()?->role === 'owner';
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
            'original_invoice_id' => $doc->original_invoice_id,
            'is_legacy' => (bool) $doc->is_legacy,
            'legacy_reason' => $doc->legacy_reason,
            'return_date' => $doc->return_date->format('Y-m-d'),
            'total_amount' => DecimalMath::money((string) $doc->total_amount),
            'refunded_amount' => DecimalMath::money((string) $doc->refunded_amount),
            'status' => $doc->status,
            'notes' => $doc->notes,
            'items' => $doc->items->map(static function (ReturnItem $line) use ($isOwner): array {
                $row = [
                    'id' => $line->id,
                    'item_id' => $line->item_id,
                    'item_name' => $line->item->name,
                    'item_unit' => $line->item->unit,
                    'sales_invoice_item_id' => $line->sales_invoice_item_id,
                    'purchase_invoice_item_id' => $line->purchase_invoice_item_id,
                    'quantity' => DecimalMath::qty((string) $line->quantity),
                    'unit_price' => DecimalMath::money((string) $line->unit_price),
                    'subtotal' => DecimalMath::money((string) $line->subtotal),
                    'override_reason' => $line->override_reason,
                    'condition' => $line->condition,
                ];
                if ($isOwner) {
                    $row['unit_cost'] = DecimalMath::cost((string) $line->unit_cost);
                    $row['cogs_amount'] = DecimalMath::money((string) $line->cogs_amount);
                    $row['cost_source'] = $line->cost_source;
                }

                return $row;
            })->values()->all(),
        ])->all();

        return ApiResponse::paginated($paginator, $data);
    }

    public function returnableInvoices(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'type' => ['required', 'string', 'in:sales_return,purchase_return'],
            'party_id' => ['required', 'integer', 'min:1'],
            'search' => ['nullable', 'string', 'max:80'],
            'cursor' => ['nullable', 'string', 'max:40'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $type = (string) $validated['type'];
        $partyId = (int) $validated['party_id'];
        $search = isset($validated['search']) ? trim((string) $validated['search']) : '';
        $cursor = isset($validated['cursor']) ? trim((string) $validated['cursor']) : '';
        $page = (int) ($validated['page'] ?? 1);
        $perPage = (int) ($validated['per_page'] ?? 50);

        $cursorDate = null;
        $cursorId = null;
        if ($cursor !== '' && preg_match('/^(\d{4}-\d{2}-\d{2})\|(\d+)$/', $cursor, $m) === 1) {
            $cursorDate = $m[1];
            $cursorId = (int) $m[2];
        }

        if ($type === 'sales_return') {
            $query = SalesInvoice::query()
                ->with('items.item:id,code,name,unit')
                ->where('party_id', $partyId)
                ->where('status', 'posted')
                // SQL-level filtering: only invoices having at least one line with remaining returnable qty > 0
                ->whereRaw('EXISTS (
                    SELECT 1 FROM sales_invoice_items sii
                    WHERE sii.sales_invoice_id = sales_invoices.id
                      AND sii.quantity > COALESCE((
                          SELECT SUM(ri.quantity)
                          FROM return_items ri
                          INNER JOIN returns r ON r.id = ri.return_id
                          WHERE r.status = \'posted\' AND ri.sales_invoice_item_id = sii.id
                      ), 0)
                )')
                ->orderByDesc('invoice_date')
                ->orderByDesc('id');
            if ($search !== '') {
                $pattern = SqlLikeEscaper::contains($search);
                $query->whereRaw("invoice_number LIKE ? ESCAPE '!'", [$pattern]);
            }
            $totalReturnable = (clone $query)->reorder()->count();
            if ($cursorDate !== null && $cursorId !== null) {
                $query->whereRaw('(invoice_date < ? OR (invoice_date = ? AND id < ?))', [$cursorDate, $cursorDate, $cursorId]);
                $invoices = $query->limit($perPage + 1)->get();
                $hasMore = $invoices->count() > $perPage;
                $invoices = $invoices->take($perPage)->values();
            } else {
                $invoices = $query->offset(($page - 1) * $perPage)->limit($perPage + 1)->get();
                $hasMore = $invoices->count() > $perPage;
                $invoices = $invoices->take($perPage)->values();
            }

            $lineIds = $invoices->flatMap(static fn (SalesInvoice $inv) => $inv->items->pluck('id'))->all();
            $returnedMap = [];
            if ($lineIds !== []) {
                $rows = ReturnItem::query()
                    ->join('returns', 'returns.id', '=', 'return_items.return_id')
                    ->where('returns.status', 'posted')
                    ->whereIn('return_items.sales_invoice_item_id', $lineIds)
                    ->groupBy('return_items.sales_invoice_item_id')
                    ->selectRaw('return_items.sales_invoice_item_id AS line_id, COALESCE(SUM(return_items.quantity), 0) AS qty')
                    ->get();
                foreach ($rows as $row) {
                    $returnedMap[(int) $row->line_id] = DecimalMath::qty((string) $row->qty);
                }
            }

            $payload = $invoices->map(function (SalesInvoice $inv) use ($returnedMap): array {
                $lines = $inv->items->map(function ($line) use ($inv, $returnedMap): array {
                    $origQty = DecimalMath::qty((string) $line->quantity);
                    $returnedQty = $returnedMap[(int) $line->id] ?? '0.000';
                    $returnableQty = DecimalMath::subQty($origQty, $returnedQty);
                    if (DecimalMath::isNegative($returnableQty)) {
                        $returnableQty = '0.000';
                    }

                    return [
                        'line_id' => $line->id,
                        'item_id' => $line->item_id,
                        'item_name' => $line->item->name,
                        'item_code' => $line->item->code,
                        'item_unit' => $line->item->unit,
                        'original_qty' => $origQty,
                        'returned_qty' => $returnedQty,
                        'returnable_qty' => $returnableQty,
                        'net_unit_price' => $this->effectiveNetUnitPrice(
                            (string) $line->subtotal,
                            (string) $line->quantity,
                            (string) $inv->subtotal,
                            (string) $inv->discount,
                        ),
                        'lot_id' => null,
                        'lot_remaining_qty' => null,
                    ];
                })->filter(static fn (array $l): bool => DecimalMath::isPositive($l['returnable_qty']))->values()->all();

                return [
                    'id' => $inv->id,
                    'invoice_number' => $inv->invoice_number,
                    'invoice_date' => $inv->invoice_date->format('Y-m-d'),
                    'total_amount' => DecimalMath::money((string) $inv->total_amount),
                    'lines' => $lines,
                ];
            })->values()->all();

            $last = $invoices->last();
            $nextCursor = ($hasMore && $last !== null) ? "{$last->invoice_date->format('Y-m-d')}|{$last->id}" : null;
            $lastPage = max(1, (int) ceil($totalReturnable / $perPage));

            return response()->json([
                'success' => true,
                'data' => $payload,
                'meta' => [
                    'current_page' => $page,
                    'last_page' => $lastPage,
                    'per_page' => $perPage,
                    'total' => $totalReturnable,
                    'has_more' => $hasMore,
                    'next_cursor' => $nextCursor,
                    'total_matching' => $totalReturnable,
                ],
            ]);
        }

        $pQuery = PurchaseInvoice::query()
            ->with('items.item:id,code,name,unit')
            ->where('party_id', $partyId)
            ->where('status', 'posted')
            // SQL-level filtering: only invoices having at least one line with both unreturned > 0 AND lot remaining > 0
            ->whereRaw('EXISTS (
                SELECT 1 FROM purchase_invoice_items pii
                INNER JOIN stock_lots sl ON sl.source_type = \'purchase\' AND sl.source_id = pii.id
                WHERE pii.purchase_invoice_id = purchase_invoices.id
                  AND sl.remaining_qty > 0
                  AND pii.quantity > COALESCE((
                      SELECT SUM(ri.quantity)
                      FROM return_items ri
                      INNER JOIN returns r ON r.id = ri.return_id
                      WHERE r.status = \'posted\' AND ri.purchase_invoice_item_id = pii.id
                  ), 0)
            )')
            ->orderByDesc('invoice_date')
            ->orderByDesc('id');
        if ($search !== '') {
            $pattern = SqlLikeEscaper::contains($search);
            $pQuery->whereRaw("invoice_number LIKE ? ESCAPE '!'", [$pattern]);
        }
        $totalReturnable = (clone $pQuery)->reorder()->count();
        if ($cursorDate !== null && $cursorId !== null) {
            $pQuery->whereRaw('(invoice_date < ? OR (invoice_date = ? AND id < ?))', [$cursorDate, $cursorDate, $cursorId]);
            $invoices = $pQuery->limit($perPage + 1)->get();
            $hasMore = $invoices->count() > $perPage;
            $invoices = $invoices->take($perPage)->values();
        } else {
            $invoices = $pQuery->offset(($page - 1) * $perPage)->limit($perPage + 1)->get();
            $hasMore = $invoices->count() > $perPage;
            $invoices = $invoices->take($perPage)->values();
        }

        $lineIds = $invoices->flatMap(static fn (PurchaseInvoice $inv) => $inv->items->pluck('id'))->all();
        $returnedMap = [];
        $lotsByLineId = [];
        if ($lineIds !== []) {
            $rows = ReturnItem::query()
                ->join('returns', 'returns.id', '=', 'return_items.return_id')
                ->where('returns.status', 'posted')
                ->whereIn('return_items.purchase_invoice_item_id', $lineIds)
                ->groupBy('return_items.purchase_invoice_item_id')
                ->selectRaw('return_items.purchase_invoice_item_id AS line_id, COALESCE(SUM(return_items.quantity), 0) AS qty')
                ->get();
            foreach ($rows as $row) {
                $returnedMap[(int) $row->line_id] = DecimalMath::qty((string) $row->qty);
            }

            $lots = StockLot::query()
                ->where('source_type', 'purchase')
                ->whereIn('source_id', $lineIds)
                ->get(['id', 'source_id', 'remaining_qty']);
            foreach ($lots as $lot) {
                $lotsByLineId[(int) $lot->source_id] = $lot;
            }
        }

        $payload = $invoices->map(function (PurchaseInvoice $inv) use ($returnedMap, $lotsByLineId): array {
            $lines = $inv->items->map(function ($line) use ($inv, $returnedMap, $lotsByLineId): array {
                $origQty = DecimalMath::qty((string) $line->quantity);
                $returnedQty = $returnedMap[(int) $line->id] ?? '0.000';
                $unreturned = DecimalMath::subQty($origQty, $returnedQty);
                $lot = $lotsByLineId[(int) $line->id] ?? null;
                $lotRemaining = $lot !== null ? DecimalMath::qty((string) $lot->remaining_qty) : '0.000';
                $returnableQty = DecimalMath::lt($unreturned, $lotRemaining) ? $unreturned : $lotRemaining;
                if (DecimalMath::isNegative($returnableQty)) {
                    $returnableQty = '0.000';
                }

                return [
                    'line_id' => $line->id,
                    'item_id' => $line->item_id,
                    'item_name' => $line->item->name,
                    'item_code' => $line->item->code,
                    'item_unit' => $line->item->unit,
                    'original_qty' => $origQty,
                    'returned_qty' => $returnedQty,
                    'returnable_qty' => $returnableQty,
                    'net_unit_price' => $this->effectiveNetUnitPrice(
                        (string) $line->subtotal,
                        (string) $line->quantity,
                        (string) $inv->subtotal,
                        (string) $inv->discount,
                    ),
                    'lot_id' => $lot?->id,
                    'lot_remaining_qty' => $lotRemaining,
                ];
            })->filter(static fn (array $l): bool => DecimalMath::isPositive($l['returnable_qty']))->values()->all();

            return [
                'id' => $inv->id,
                'invoice_number' => $inv->invoice_number,
                'invoice_date' => $inv->invoice_date->format('Y-m-d'),
                'total_amount' => DecimalMath::money((string) $inv->total_amount),
                'lines' => $lines,
            ];
        })->values()->all();

        $last = $invoices->last();
        $nextCursor = ($hasMore && $last !== null) ? "{$last->invoice_date->format('Y-m-d')}|{$last->id}" : null;
        $lastPage = max(1, (int) ceil($totalReturnable / $perPage));

        return response()->json([
            'success' => true,
            'data' => $payload,
            'meta' => [
                'current_page' => $page,
                'last_page' => $lastPage,
                'per_page' => $perPage,
                'total' => $totalReturnable,
                'has_more' => $hasMore,
                'next_cursor' => $nextCursor,
                'total_matching' => $totalReturnable,
            ],
        ]);
    }

    public function supplierLots(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'party_id' => ['required', 'integer', 'min:1'],
            'item_id' => ['nullable', 'integer', 'min:1'],
            'search' => ['nullable', 'string', 'max:80'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $perPage = (int) ($validated['per_page'] ?? 50);
        $query = StockLot::query()
            ->with('item:id,code,name,unit')
            ->where('party_id', (int) $validated['party_id'])
            ->where('source_type', 'purchase')
            ->where('remaining_qty', '>', 0)
            ->orderByDesc('received_date')
            ->orderByDesc('id');
        if (! empty($validated['item_id'])) {
            $query->where('item_id', (int) $validated['item_id']);
        }
        if (isset($validated['search']) && trim((string) $validated['search']) !== '') {
            $pattern = SqlLikeEscaper::contains((string) $validated['search']);
            $query->whereHas('item', static function ($sub) use ($pattern): void {
                $sub->whereRaw("name LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("code LIKE ? ESCAPE '!'", [$pattern]);
            });
        }

        $isOwner = $request->user()?->role === 'owner';
        $paginator = $query->paginate($perPage);
        $lots = collect($paginator->items())->map(static function (StockLot $lot) use ($isOwner): array {
            $row = [
                'id' => $lot->id,
                'item_id' => $lot->item_id,
                'item_name' => $lot->item?->name,
                'item_unit' => $lot->item?->unit,
                'remaining_qty' => DecimalMath::qty((string) $lot->remaining_qty),
                'received_date' => $lot->received_date->format('Y-m-d'),
                'notes' => $lot->notes,
            ];
            if ($isOwner) {
                $row['unit_cost'] = DecimalMath::cost((string) $lot->unit_cost);
            }

            return $row;
        })->values()->all();

        return ApiResponse::paginated($paginator, $lots);
    }

    public function store(StoreReturnRequest $request, CreateReturnAction $action): JsonResponse
    {
        $doc = $action->execute($request->validated(), (int) $request->user()?->id);

        return ApiResponse::created([
            'id' => $doc->id,
            'return_number' => $doc->return_number,
            'type' => $doc->type,
            'party_name' => $doc->party->name,
            'original_invoice_id' => $doc->original_invoice_id,
            'is_legacy' => (bool) $doc->is_legacy,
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

    private function effectiveNetUnitPrice(
        string $lineSubtotal,
        string $lineQty,
        string $invoiceSubtotal,
        string $invoiceDiscount,
    ): string {
        $netLine = DecimalMath::money($lineSubtotal);
        if (DecimalMath::isPositive($invoiceDiscount) && DecimalMath::isPositive($invoiceSubtotal)) {
            $share = DecimalMath::div(
                DecimalMath::mul($lineSubtotal, $invoiceDiscount, 8),
                $invoiceSubtotal,
                DecimalMath::MONEY_SCALE,
            );
            $netLine = DecimalMath::subMoney($lineSubtotal, $share);
        }

        return DecimalMath::divMoney($netLine, $lineQty);
    }
}
