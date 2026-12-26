<?php

declare(strict_types=1);

namespace App\Modules\Attachments\Console;

use App\Modules\Attachments\Models\Attachment;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use App\Support\Audit\AuditLogger;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

/**
 * Safely purges soft-deleted attachment files older than N days (default: 90)
 * and optionally sweeps orphan files on disk with zero DB reference.
 * Defaults strictly to read-only dry-run and logs every deletion to audit_logs!
 */
final class PurgeDeletedAttachmentsCommand extends Command
{
    protected $signature = 'attachments:purge-deleted
        {--factory=factory_1 : Factory key}
        {--days=90 : Minimum age in days since deleted_at / file mtime}
        {--sweep-orphans : Also scan and remove orphan files on disk with no DB record}
        {--apply : Actually delete files and rows (omit for dry-run)}';

    protected $description = 'Dry-run or purge soft-deleted attachments (and optional disk orphans) with audit logging.';

    public function handle(
        FactoryRegistryInterface $registry,
        FactoryConnectionSwitcherInterface $switcher,
    ): int {
        $factory = (string) $this->option('factory');
        if (! $registry->isValidKey($factory)) {
            $this->error("Invalid factory key: {$factory}");

            return self::FAILURE;
        }
        $switcher->useFactory($factory);

        $days = max(7, (int) $this->option('days'));
        $apply = (bool) $this->option('apply');
        $sweepOrphans = (bool) $this->option('sweep-orphans');
        $cutoff = now()->subDays($days);

        $rows = Attachment::query()
            ->whereNotNull('deleted_at')
            ->where('deleted_at', '<=', $cutoff)
            ->orderBy('id')
            ->get();

        $this->info(($apply ? 'PURGE' : 'DRY-RUN').": found {$rows->count()} soft-deleted attachments older than {$days} days.");

        $purged = 0;
        if ($apply) {
            foreach ($rows as $row) {
                if (is_string($row->file_path) && str_starts_with($row->file_path, "{$factory}/attachments/")) {
                    Storage::disk('local')->delete($row->file_path);
                }
                $before = [
                    'attachable_type' => $row->attachable_type,
                    'attachable_id' => $row->attachable_id,
                    'file_path' => $row->file_path,
                    'size_bytes' => $row->size_bytes,
                ];
                $entityId = $row->id;
                $row->delete();
                AuditLogger::log(
                    action: 'attachment.purged',
                    entityType: 'attachment',
                    entityId: $entityId,
                    userId: null,
                    reason: "تنظيف مرفق محذوف منطقياً أقدم من {$days} يوماً",
                    before: $before,
                );
                $purged++;
            }
            $this->info("Purged {$purged} soft-deleted attachments.");
        }

        if ($sweepOrphans) {
            $prefix = "{$factory}/attachments";
            $diskFiles = Storage::disk('local')->exists($prefix) ? Storage::disk('local')->allFiles($prefix) : [];
            $knownPaths = array_flip(Attachment::query()->pluck('file_path')->all());
            $orphans = [];
            foreach ($diskFiles as $path) {
                if (isset($knownPaths[$path])) {
                    continue;
                }
                $mtime = Storage::disk('local')->lastModified($path);
                if ($mtime <= $cutoff->timestamp) {
                    $orphans[] = $path;
                }
            }
            $this->info(($apply ? 'SWEEP' : 'DRY-RUN').': found '.count($orphans)." orphan disk files older than {$days} days.");
            if ($apply) {
                foreach ($orphans as $path) {
                    Storage::disk('local')->delete($path);
                    AuditLogger::log(
                        action: 'attachment.orphan_swept',
                        entityType: 'attachment',
                        entityId: null,
                        userId: null,
                        reason: "حذف ملف يتيم غير مرتبط بقاعدة البيانات أقدم من {$days} يوماً",
                        before: ['file_path' => $path],
                    );
                }
                $this->info('Swept '.count($orphans).' orphan disk file(s).');
            }
        }

        return self::SUCCESS;
    }
}
