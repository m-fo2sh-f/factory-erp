<?php

declare(strict_types=1);

namespace App\Modules\Expenses\Controllers;

use App\Modules\Expenses\Models\Expense;
use App\Support\Accounting\DatePolicyGuard;
use App\Support\Audit\AuditLogger;
use App\Support\Http\ApiResponse;
use App\Support\Math\DecimalMath;
use App\Support\Sequences\NumberSequenceInterface;
use App\Support\Text\StringNormalizer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class ExpensesController
{
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'category' => ['nullable', 'string'],
        ], [
            'from.date_format' => 'صيغة تاريخ البداية غير صحيحة',
            'to.date_format' => 'صيغة تاريخ النهاية غير صحيحة',
            'to.after_or_equal' => 'تاريخ النهاية يجب أن يكون بعد أو يساوي تاريخ البداية',
        ]);

        $query = Expense::query()->orderByDesc('expense_date')->orderByDesc('id');

        if (isset($validated['from']) && $validated['from'] !== '') {
            $query->where('expense_date', '>=', (string) $validated['from']);
        }
        if (isset($validated['to']) && $validated['to'] !== '') {
            $query->where('expense_date', '<=', (string) $validated['to']);
        }
        $cat = $validated['category'] ?? null;
        if (is_string($cat) && in_array($cat, ['salaries', 'electricity', 'rent', 'transport', 'maintenance', 'other'], true)) {
            $query->where('category', $cat);
        }

        $totalPostedAgg = (clone $query)
            ->reorder()
            ->where('status', 'posted')
            ->selectRaw('COALESCE(SUM(amount), 0) AS total_amount')
            ->first();
        $totalPosted = DecimalMath::money((string) ($totalPostedAgg?->total_amount ?? '0'));

        $perPage = min(max((int) $request->query('per_page', 30), 1), 100);
        $paginator = $query->paginate($perPage);

        $data = collect($paginator->items())->map(static fn (Expense $e): array => [
            'id' => $e->id,
            'expense_number' => $e->expense_number,
            'expense_date' => $e->expense_date->format('Y-m-d'),
            'category' => $e->category,
            'description' => $e->description,
            'amount' => DecimalMath::money((string) $e->amount),
            'status' => $e->status,
            'notes' => $e->notes,
        ])->all();

        return ApiResponse::paginated($paginator, $data, [
            'summary' => ['total_posted_amount' => $totalPosted],
        ]);
    }

    public function store(Request $request, NumberSequenceInterface $sequences): JsonResponse
    {
        $validated = $request->validate([
            'expense_date' => ['required', 'date_format:Y-m-d'],
            'category' => ['required', 'string', Rule::in(['salaries', 'electricity', 'rent', 'transport', 'maintenance', 'other'])],
            'description' => ['required', 'string', 'max:255'],
            'amount' => ['required', 'string', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ], [
            'expense_date.required' => 'يرجى تحديد تاريخ المصروف',
            'expense_date.date_format' => 'صيغة تاريخ المصروف غير صحيحة',
            'category.required' => 'يرجى اختيار بند المصروف',
            'category.in' => 'بند المصروف غير صحيح',
            'description.required' => 'يرجى كتابة بيان المصروف',
            'description.max' => 'بيان المصروف يجب ألا يتجاوز 255 حرفاً',
            'amount.required' => 'يرجى إدخال المبلغ',
            'amount.string' => 'المبلغ يجب أن يُرسل كنص رقمي دقيق',
            'amount.regex' => 'صيغة المبلغ غير صحيحة',
            'notes.max' => 'الملاحظات يجب ألا تتجاوز 1000 حرف',
        ]);

        $amount = DecimalMath::money((string) $validated['amount']);
        if (! DecimalMath::isPositive($amount)) {
            throw ValidationException::withMessages(['amount' => ['مبلغ المصروف يجب أن يكون أكبر من صفر']]);
        }
        DatePolicyGuard::assertAllowed((string) $validated['expense_date'], 'expense_date');

        $expense = DB::transaction(static fn (): Expense => Expense::query()->create([
            'expense_number' => $sequences->next('expense', 'EXP', 6),
            'expense_date' => $validated['expense_date'],
            'category' => $validated['category'],
            'description' => trim($validated['description']),
            'amount' => $amount,
            'status' => 'posted',
            'notes' => StringNormalizer::nullableTrim($validated['notes'] ?? null),
            'created_by' => (int) $request->user()?->id,
        ]));

        return ApiResponse::created([
            'id' => $expense->id,
            'expense_number' => $expense->expense_number,
            'amount' => DecimalMath::money((string) $expense->amount),
            'status' => $expense->status,
        ], 'تم تسجيل المصروف بنجاح');
    }

    public function cancel(Request $request, Expense $expense): JsonResponse
    {
        $userId = (int) $request->user()?->id;
        $updated = DB::transaction(static function () use ($expense, $userId): Expense {
            $locked = Expense::query()->whereKey($expense->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === 'cancelled') {
                throw ValidationException::withMessages(['expense' => ['تم إلغاء هذا المصروف مسبقاً']]);
            }
            $today = now()->toDateString();
            DatePolicyGuard::assertPeriodOpenForCancel($locked->expense_date->format('Y-m-d'), 'expense');
            DatePolicyGuard::assertAllowed($today, 'expense');

            $locked->update(['status' => 'cancelled', 'cancelled_at' => $today]);

            AuditLogger::log(
                action: 'expense.cancelled',
                entityType: 'expense',
                entityId: $locked->id,
                userId: $userId,
                reason: "إلغاء مصروف {$locked->expense_number}",
            );

            return $locked;
        });

        return ApiResponse::success([
            'id' => $updated->id,
            'status' => $updated->status,
        ], 'تم إلغاء المصروف بنجاح');
    }
}
