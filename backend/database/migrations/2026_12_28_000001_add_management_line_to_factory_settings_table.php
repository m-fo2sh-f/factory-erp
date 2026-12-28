<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('factory_settings', 'management_line')) {
            Schema::table('factory_settings', static function (Blueprint $table): void {
                $table->string('management_line', 150)->nullable()->after('subtitle');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('factory_settings', 'management_line')) {
            Schema::table('factory_settings', static function (Blueprint $table): void {
                $table->dropColumn('management_line');
            });
        }
    }
};
