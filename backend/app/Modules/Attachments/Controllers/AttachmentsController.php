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
use App\Modules\Settings\Models\FactorySetting;
use App\Support\Audit\AuditLogger;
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
    private const int MAX_DIMENSION = 8000;

    private const int MAX_PIXELS = 25000000;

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
            ->whereNull('deleted_at')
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

        // Enforce per-record & per-factory storage quotas
        $recordCount = Attachment::query()
            ->whereNull('deleted_at')
            ->where('attachable_type', $attachableType)
            ->where('attachable_id', $attachableId)
            ->count();
        if ($recordCount >= 20) {
            throw ValidationException::withMessages([
                'file' => ['الحد الأقصى هو 20 صورة لكل مستند'],
            ]);
        }
        $factoryBytes = (int) Attachment::query()->whereNull('deleted_at')->sum('size_bytes');
        if ($factoryBytes >= 500 * 1024 * 1024) {
            throw ValidationException::withMessages([
                'file' => ['تم بلوغ الحد الأقصى لمساحة صور هذا المصنع (500 ميجابايت) — راجع النسخ الاحتياطي'],
            ]);
        }

        /** @var UploadedFile $file */
        $file = $validated['file'];
        $realPath = $file->getRealPath();
        $imgInfo = $realPath !== false ? @getimagesize($realPath) : false;
        if ($imgInfo === false || $imgInfo[0] < 1 || $imgInfo[1] < 1) {
            throw ValidationException::withMessages([
                'file' => ['الملف المرفوع ليس صورة صالحة'],
            ]);
        }
        if ($imgInfo[0] > self::MAX_DIMENSION || $imgInfo[1] > self::MAX_DIMENSION) {
            throw ValidationException::withMessages([
                'file' => ['أبعاد الصورة كبيرة جداً (الحد الأقصى 8000×8000 بكسل)'],
            ]);
        }
        if (((int) $imgInfo[0] * (int) $imgInfo[1]) > self::MAX_PIXELS) {
            throw ValidationException::withMessages([
                'file' => ['دقة الصورة عالية جداً (الحد الأقصى 25 ميجابكسل لحماية ذاكرة الخادم)'],
            ]);
        }

        $allowedImageTypes = [
            IMAGETYPE_JPEG => ['ext' => 'jpg', 'mime' => 'image/jpeg'],
            IMAGETYPE_PNG => ['ext' => 'png', 'mime' => 'image/png'],
            IMAGETYPE_WEBP => ['ext' => 'webp', 'mime' => 'image/webp'],
        ];
        $imageType = $imgInfo[2] ?? 0;
        if (! isset($allowedImageTypes[$imageType])) {
            throw ValidationException::withMessages([
                'file' => ['نوع الصورة غير مدعوم — يُسمح بـ JPG أو PNG أو WebP فقط'],
            ]);
        }

        $ext = $allowedImageTypes[$imageType]['ext'];
        $mimeType = $allowedImageTypes[$imageType]['mime'];
        $factoryKey = $factoryContext->key();
        $directory = "{$factoryKey}/attachments/".now()->format('Y-m');
        $filename = Str::uuid()->toString().'.'.$ext;
        $storedPath = "{$directory}/{$filename}";

        // Re-encode via GD to strip EXIF & neutralize polyglot payloads (fail-closed outside testing if GD unavailable!)
        $encodedBytes = $this->reencodeCleanImage((string) $realPath, $imageType);
        if ($encodedBytes !== null) {
            if (! Storage::disk('local')->put($storedPath, $encodedBytes)) {
                return ApiResponse::error('تعذر حفظ ملف الصورة على القرص', 500);
            }
            $finalSize = strlen($encodedBytes);
        } elseif (! app()->environment('testing')) {
            return ApiResponse::error('تعذر إعادة ترميز الصورة وتنظيفها بأمان — تم رفض الملف', 422);
        } else {
            $storedResult = $file->storeAs($directory, $filename, 'local');
            if (! is_string($storedResult) || $storedResult === '') {
                return ApiResponse::error('تعذر حفظ ملف الصورة على القرص', 500);
            }
            $storedPath = $storedResult;
            $finalSize = (int) $file->getSize();
        }

        $safeName = self::sanitizeOriginalName($file->getClientOriginalName(), $ext);

        try {
            $userId = (int) $request->user()?->id;
            $attachment = DB::transaction(static function () use ($modelClass, $attachableType, $attachableId, $storedPath, $safeName, $mimeType, $finalSize, $validated, $userId): Attachment {
                // Lock factory_settings row as a per-factory mutex so concurrent uploads to different docs cannot exceed 500MB!
                FactorySetting::query()->orderBy('id')->lockForUpdate()->first();
                // Lock parent document so concurrent uploads cannot exceed 20 files per document!
                $modelClass::query()->whereKey($attachableId)->lockForUpdate()->firstOrFail();

                $recordCount = Attachment::query()
                    ->whereNull('deleted_at')
                    ->where('attachable_type', $attachableType)
                    ->where('attachable_id', $attachableId)
                    ->count();
                if ($recordCount >= 20) {
                    throw ValidationException::withMessages(['file' => ['الحد الأقصى هو 20 صورة لكل مستند']]);
                }

                $factoryBytes = (int) Attachment::query()->whereNull('deleted_at')->sum('size_bytes');
                if (($factoryBytes + $finalSize) > 500 * 1024 * 1024) {
                    throw ValidationException::withMessages([
                        'file' => ['تم بلوغ الحد الأقصى لمساحة صور هذا المصنع (500 ميجابايت) — راجع النسخ الاحتياطي'],
                    ]);
                }

                $created = Attachment::query()->create([
                    'attachable_type' => $attachableType,
                    'attachable_id' => $attachableId,
                    'file_path' => $storedPath,
                    'original_name' => $safeName,
                    'mime_type' => $mimeType,
                    'size_bytes' => $finalSize,
                    'caption' => StringNormalizer::nullableTrim($validated['caption'] ?? null),
                    'uploaded_by' => $userId,
                    'created_at' => now(),
                ]);

                AuditLogger::log(
                    action: 'attachment.uploaded',
                    entityType: 'attachment',
                    entityId: $created->id,
                    userId: $userId,
                    after: [
                        'attachable_type' => $attachableType,
                        'attachable_id' => $attachableId,
                        'size_bytes' => $finalSize,
                    ],
                );

                return $created;
            });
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
        if ($attachment->deleted_at !== null) {
            return ApiResponse::error('الصورة المطلوبة محذوفة', 404);
        }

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

    public function destroy(Request $request, Attachment $attachment): JsonResponse
    {
        $userId = (int) $request->user()?->id;

        DB::transaction(static function () use ($attachment, $userId): void {
            $locked = Attachment::query()->whereKey($attachment->id)->lockForUpdate()->firstOrFail();
            if ($locked->deleted_at !== null) {
                throw ValidationException::withMessages(['attachment' => ['الصورة محذوفة مسبقاً']]);
            }

            $locked->update(['deleted_at' => now()]);

            AuditLogger::log(
                action: 'attachment.deleted',
                entityType: 'attachment',
                entityId: $locked->id,
                userId: $userId,
                reason: 'حذف مرفق (حذف منطقي مع حفظ الملف للتدقيق)',
                before: [
                    'attachable_type' => $locked->attachable_type,
                    'attachable_id' => $locked->attachable_id,
                    'original_name' => $locked->original_name,
                ],
            );
        });

        return ApiResponse::success(null, 'تم حذف الصورة بنجاح');
    }

    private function reencodeCleanImage(string $path, int $imageType): ?string
    {
        if (! function_exists('imagecreatetruecolor')) {
            return null;
        }

        $src = match ($imageType) {
            IMAGETYPE_JPEG => function_exists('imagecreatefromjpeg') ? @imagecreatefromjpeg($path) : false,
            IMAGETYPE_PNG => function_exists('imagecreatefrompng') ? @imagecreatefrompng($path) : false,
            IMAGETYPE_WEBP => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($path) : false,
            default => false,
        };

        if ($src === false) {
            return null;
        }

        // Preserve phone camera EXIF orientation BEFORE re-encoding strips all metadata!
        if ($imageType === IMAGETYPE_JPEG && function_exists('exif_read_data') && function_exists('imagerotate')) {
            $exif = @exif_read_data($path);
            $orientation = is_array($exif) ? (int) ($exif['Orientation'] ?? 1) : 1;
            $angle = match ($orientation) {
                3 => 180,
                6 => -90,
                8 => 90,
                default => 0,
            };
            if ($angle !== 0) {
                $rotated = @imagerotate($src, $angle, 0);
                if ($rotated !== false) {
                    imagedestroy($src);
                    $src = $rotated;
                }
            }
        }

        ob_start();
        try {
            $ok = match ($imageType) {
                IMAGETYPE_JPEG => imagejpeg($src, null, 88),
                IMAGETYPE_PNG => (static function () use ($src): bool {
                    imagealphablending($src, false);
                    imagesavealpha($src, true);

                    return imagepng($src, null, 6);
                })(),
                IMAGETYPE_WEBP => function_exists('imagewebp') && imagewebp($src, null, 88),
                default => false,
            };
            $bytes = ob_get_clean();
            imagedestroy($src);

            return ($ok && is_string($bytes) && $bytes !== '') ? $bytes : null;
        } catch (Throwable) {
            ob_end_clean();
            imagedestroy($src);

            return null;
        }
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
