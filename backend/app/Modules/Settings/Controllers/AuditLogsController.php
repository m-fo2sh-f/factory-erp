<?php

declare(strict_types=1);

namespace App\Modules\Settings\Controllers;

use App\Support\Http\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class AuditLogsController
{
    public function index(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->query('per_page', 30), 1), 100);
        $action = $request->query('action');

        $query = DB::table('audit_logs')->orderByDesc('id');
        if (is_string($action) && trim($action) !== '') {
            $query->where('action', trim($action));
        }

        $paginator = $query->paginate($perPage);

        return ApiResponse::paginated($paginator, $paginator->items());
    }
}
