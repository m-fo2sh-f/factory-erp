<?php

declare(strict_types=1);

namespace App\Modules\Expenses\Controllers;

use App\Modules\Expenses\Models\Expense;
use App\Support\Http\ApiResponse;
use App\Support\Math\DecimalMath;
use App\Support\Sequences\NumberSequenceInterface;
use App\Support\Text\StringNormalizer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class ExpensesController
{
    public function index(Request $request): JsonResponse
    {
        $query = Expense::query()->orderByDesc('expense_date')->orderByDesc('id');

        if ($request->query('from')) {
            $query->where('expense_date', '>=', (string) $request->query('from'));
        }
        if ($request->query('to')) {
            $query->where('expense_date', '<=', (string) $request->query('to'));
        }
        $cat = $request->query('category');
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
            'category.required' => 'يرجى اختيار بند المصروف',
            'description.required' => 'يرجى كتابة بيان المصروف',
            'amount.required' => 'يرجى إدخال المبلغ',
            'amount.string' => 'المبلغ يجب أن يُرسل كنص رقمي دقيق',
            'amount.regex' => 'صيغة المبلغ غير صحيحة',
        ]);

        $amount = DecimalMath::money((string) $validated['amount']);
        if (! DecimalMath::isPositive($amount)) {
            throw ValidationException::withMessages(['amount' => ['مبلغ المصروف يجب أن يكون أكبر من صفر']]);
        }

        $expense = Expense::query()->create([
            'expense_number' => $sequences->next('expense', 'EXP', 6),
            'expense_date' => $validated['expense_date'],
            'category' => $validated['category'],
            'description' => trim($validated['description']),
            'amount' => $amount,
            'status' => 'posted',
            'notes' => StringNormalizer::nullableTrim($validated['notes'] ?? null),
            'created_by' => (int) $request->user()?->id,
        ]);

        return ApiResponse::created([
            'id' => $expense->id,
            'expense_number' => $expense->expense_number,
            'amount' => DecimalMath::money((string) $expense->amount),
            'status' => $expense->status,
        ], 'تم تسجيل المصروف بنجاح');
    }

    public function cancel(Expense $expense): JsonResponse
    {
        if ($expense->status === 'cancelled') {
            throw ValidationException::withMessages(['expense' => ['تم إلغاء هذا المصروف مسبقاً']]);
        }

        $expense->update(['status' => 'cancelled']);

        return ApiResponse::success([
            'id' => $expense->id,
            'status' => $expense->status,
        ], 'تم إلغاء المصروف بنجاح');
    }
}
