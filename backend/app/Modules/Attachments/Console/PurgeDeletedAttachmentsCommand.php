<?php

declare(strict_types=1);

namespace App\Modules\Attachments\Console;

use App\Modules\Attachments\Models\Attachment;
use App\Modules\Factory\Contracts\FactoryConnectionSwitcherInterface;
use App\Modules\Factory\Contracts\FactoryRegistryInterface;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

/**
 * Safely purges soft-deleted attachment files older than N days (default: 90).
 * Defaults to read-only dry-run!
 */
final class PurgeDeletedAttachmentsCommand extends Command
{
    protected $signature = 'attachments:purge-deleted
        {--factory=factory_1 : Factory key}
        {--days=90 : Minimum age in days since deleted_at}
        {--apply : Actually delete files and rows (omit for dry-run)}';

    protected $description = 'Dry-run or purge soft-deleted attachment files older than N days.';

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
        $cutoff = now()->subDays($days);

        $rows = Attachment::query()
            ->whereNotNull('deleted_at')
            ->where('deleted_at', '<=', $cutoff)
            ->orderBy('id')
            ->get();

        $this->info(($apply ? 'PURGE' : 'DRY-RUN').": found {$rows->count()} soft-deleted attachments older than {$days} days.");
        if (! $apply) {
            return self::SUCCESS;
        }

        $purged = 0;
        foreach ($rows as $row) {
            if (is_string($row->file_path) && str_starts_with($row->file_path, "{$factory}/attachments/")) {
                Storage::disk('local')->delete($row->file_path);
            }
            $row->delete();
            $purged++;
        }

        $this->info("Purged {$purged} soft-deleted attachments.");

        return self::SUCCESS;
    }
}
