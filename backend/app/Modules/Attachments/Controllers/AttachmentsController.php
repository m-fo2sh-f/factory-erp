<?php

declare(strict_types=1);

namespace App\Modules\Attachments\Controllers;

use App\Modules\Attachments\Models\Attachment;
use App\Modules\Expenses\Models\Expense;
use App\Modules\Factory\Contracts\FactoryContextInterface;
use App\Modules\Payments\Models\Payment;
use App\Modules\Purchases\Models\PurchaseInvoice;
use App\Modules\Returns\Models\ReturnDocument;
use App\Modules\Sales\Models\SalesInvoice;
use App\Support\Http\ApiResponse;
use App\Support\Text\StringNormalizer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

final class AttachmentsController
{
    /** @var array<string, class-string> */
    private const array ATTACHABLE_MODELS = [
        'purchase_invoice' => PurchaseInvoice::class,
        'sales_invoice' => SalesInvoice::class,
        'payment' => Payment::class,
        'return' => ReturnDocument::class,
        'expense' => Expense::class,
    ];

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'attachable_type' => ['required', 'string', Rule::in(array_keys(self::ATTACHABLE_MODELS))],
            'attachable_id' => ['required', 'integer', 'min:1'],
        ]);

        $rows = Attachment::query()
            ->where('attachable_type', $validated['attachable_type'])
            ->where('attachable_id', (int) $validated['attachable_id'])
            ->orderByDesc('id')
            ->get()
            ->map(static fn (Attachment $a): array => [
                'id' => $a->id,
                'attachable_type' => $a->attachable_type,
                'attachable_id' => $a->attachable_id,
                'original_name' => $a->original_name,
                'mime_type' => $a->mime_type,
                'size_bytes' => $a->size_bytes,
                'caption' => $a->caption,
                'created_at' => $a->created_at?->toIso8601String(),
            ])->values()->all();

        return ApiResponse::success($rows);
    }

    public function store(Request $request, FactoryContextInterface $factoryContext): JsonResponse
    {
        $validated = $request->validate([
            'attachable_type' => ['required', 'string', Rule::in(array_keys(self::ATTACHABLE_MODELS))],
            'attachable_id' => ['required', 'integer', 'min:1'],
            'file' => ['required', 'file', 'mimes:jpeg,jpg,png,webp', 'max:10240'],
            'caption' => ['nullable', 'string', 'max:255'],
        ], [
            'attachable_type.required' => 'نوع السجل غير محدد',
            'attachable_id.required' => 'معرف السجل غير محدد',
            'file.required' => 'يرجى اختيار صورة للرفع',
            'file.mimes' => 'يُسمح برفع صور فقط (JPG / PNG / WebP)',
            'file.max' => 'حجم الصورة يجب ألا يتجاوز 10 ميجابايت',
        ]);

        $attachableType = (string) $validated['attachable_type'];
        $attachableId = (int) $validated['attachable_id'];
        $modelClass = self::ATTACHABLE_MODELS[$attachableType];
        if (! $modelClass::query()->whereKey($attachableId)->exists()) {
            throw ValidationException::withMessages([
                'attachable_id' => ['السجل المطلوب إرفاق الصورة به غير موجود'],
            ]);
        }

        /** @var UploadedFile $file */
        $file = $validated['file'];
        $factoryKey = $factoryContext->key();
        $ext = strtolower($file->extension() ?: 'jpg');
        $directory = "{$factoryKey}/attachments/".now()->format('Y-m');
        $filename = Str::uuid()->toString().'.'.$ext;
        $storedPath = $file->storeAs($directory, $filename, 'local');
        if (! is_string($storedPath) || $storedPath === '') {
            return ApiResponse::error('تعذر حفظ ملف الصورة على القرص', 500);
        }

        $safeName = self::sanitizeOriginalName($file->getClientOriginalName(), $ext);

        try {
            $attachment = Attachment::query()->create([
                'attachable_type' => $attachableType,
                'attachable_id' => $attachableId,
                'file_path' => $storedPath,
                'original_name' => $safeName,
                'mime_type' => $file->getMimeType() ?: 'image/jpeg',
                'size_bytes' => (int) $file->getSize(),
                'caption' => StringNormalizer::nullableTrim($validated['caption'] ?? null),
                'uploaded_by' => (int) $request->user()?->id,
                'created_at' => now(),
            ]);
        } catch (Throwable $e) {
            Storage::disk('local')->delete($storedPath);
            throw $e;
        }

        return ApiResponse::created([
            'id' => $attachment->id,
            'attachable_type' => $attachment->attachable_type,
            'attachable_id' => $attachment->attachable_id,
            'original_name' => $attachment->original_name,
            'mime_type' => $attachment->mime_type,
            'size_bytes' => $attachment->size_bytes,
            'caption' => $attachment->caption,
            'created_at' => $attachment->created_at?->toIso8601String(),
        ], 'تم رفع الصورة وحفظها بنجاح');
    }

    public function file(Attachment $attachment, FactoryContextInterface $factoryContext): StreamedResponse|JsonResponse
    {
        $factoryPrefix = $factoryContext->key().'/attachments/';
        if (! str_starts_with($attachment->file_path, $factoryPrefix) || ! Storage::disk('local')->exists($attachment->file_path)) {
            return ApiResponse::error('الصورة المطلوبة غير موجودة', 404);
        }

        $downloadName = self::sanitizeOriginalName($attachment->original_name, 'jpg');

        return Storage::disk('local')->response($attachment->file_path, $downloadName, [
            'Content-Type' => $attachment->mime_type,
            'Cache-Control' => 'private, max-age=3600',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'",
        ]);
    }

    public function destroy(Attachment $attachment, FactoryContextInterface $factoryContext): JsonResponse
    {
        $factoryPrefix = $factoryContext->key().'/attachments/';

        DB::transaction(static function () use ($attachment, $factoryPrefix): void {
            $locked = Attachment::query()->whereKey($attachment->id)->lockForUpdate()->firstOrFail();
            $path = (string) $locked->file_path;
            $locked->delete();

            if (str_starts_with($path, $factoryPrefix)) {
                DB::afterCommit(static function () use ($path): void {
                    if (Storage::disk('local')->exists($path)) {
                        Storage::disk('local')->delete($path);
                    }
                });
            }
        });

        return ApiResponse::success(null, 'تم حذف الصورة بنجاح');
    }

    private static function sanitizeOriginalName(string $rawName, string $fallbackExt): string
    {
        $clean = str_replace(['/', '\\', "\r", "\n", '"'], '_', basename($rawName));
        $clean = trim($clean);
        if ($clean === '') {
            return 'attachment.'.$fallbackExt;
        }

        return Str::limit($clean, 200, '');
    }
}
