<?php

declare(strict_types=1);

namespace App\Modules\Production\Actions;

use App\Modules\Catalog\Models\Item;
use App\Modules\Inventory\Contracts\StockLotIssuerInterface;
use App\Modules\Inventory\Contracts\StockLotReceiverInterface;
use App\Modules\Production\Models\ProductionBatch;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CancelProductionBatchAction
{
    public function __construct(
        private readonly StockLotReceiverInterface $stockReceiver,
        private readonly StockLotIssuerInterface $stockIssuer,
    ) {}

    public function execute(int $batchId, int $userId): ProductionBatch
    {
        return DB::transaction(function () use ($batchId, $userId): ProductionBatch {
            $batch = ProductionBatch::query()->where('id', $batchId)->lockForUpdate()->firstOrFail();
            $today = now()->toDateString();
            DatePolicyGuard::assertPeriodOpenForCancel($batch->batch_date->format('Y-m-d'), 'batch');
            DatePolicyGuard::assertAllowed($today, 'batch');
            if ($batch->status === 'cancelled') {
                throw ValidationException::withMessages([
                    'batch' => ['تم إلغاء إذن التقفيل هذا مسبقاً'],
                ]);
            }

            $materials = $batch->materials()->orderBy('id')->get();
            $allItemIds = array_values(array_unique(array_merge(
                [(int) $batch->finished_item_id],
                $materials->pluck('item_id')->map(static fn (mixed $id): int => (int) $id)->all(),
            )));
            sort($allItemIds);

            Item::query()->whereIn('id', $allItemIds)->orderBy('id')->lockForUpdate()->get();

            // Blocks cancellation if any piece of the produced finished lot was already sold.
            $this->stockReceiver->reverseReceivedLot(
                sourceType: 'production',
                sourceId: $batch->id,
                referenceType: 'production_batch_cancel',
                referenceId: $batch->id,
                createdBy: $userId,
                notes: "إلغاء تقفيل شيفت {$batch->batch_code}",
            );

            foreach ($materials as $material) {
                $this->stockIssuer->restoreAllocatedLots(
                    itemId: (int) $material->item_id,
                    allocatableType: 'production_material',
                    allocatableId: $material->id,
                    referenceType: 'production_batch_cancel',
                    referenceId: $batch->id,
                    createdBy: $userId,
                    notes: "استرجاع خام لإلغاء {$batch->batch_code}",
                );
            }

            $batch->update(['status' => 'cancelled', 'cancelled_at' => $today]);

            AuditLogger::log(
                action: 'production.cancelled',
                entityType: 'production_batch',
                entityId: $batch->id,
                userId: $userId,
                reason: "إلغاء تقفيل شيفت {$batch->batch_code}",
            );

            return $batch->load(['finishedItem:id,code,name,unit', 'materials.item:id,code,name,unit,type']);
        });
    }
}
