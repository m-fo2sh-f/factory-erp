<?php

declare(strict_types=1);

namespace App\Modules\Attachments\Controllers;

use App\Modules\Attachments\Models\Attachment;
use App\Modules\Factory\Contracts\FactoryContextInterface;
use App\Support\Http\ApiResponse;
use App\Support\Text\StringNormalizer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class AttachmentsController
{
    private const array ALLOWED_TYPES = [
        'purchase_invoice',
        'sales_invoice',
        'payment',
        'return',
        'expense',
    ];

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'attachable_type' => ['required', 'string', Rule::in(self::ALLOWED_TYPES)],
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
            'attachable_type' => ['required', 'string', Rule::in(self::ALLOWED_TYPES)],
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

        /** @var UploadedFile $file */
        $file = $validated['file'];
        $factoryKey = $factoryContext->key();
        $ext = strtolower($file->extension() ?: 'jpg');
        $directory = "{$factoryKey}/attachments/".now()->format('Y-m');
        $filename = Str::uuid()->toString().'.'.$ext;
        $storedPath = $file->storeAs($directory, $filename, 'local');

        $attachment = Attachment::query()->create([
            'attachable_type' => $validated['attachable_type'],
            'attachable_id' => (int) $validated['attachable_id'],
            'file_path' => $storedPath,
            'original_name' => $file->getClientOriginalName(),
            'mime_type' => $file->getMimeType() ?: 'image/jpeg',
            'size_bytes' => (int) $file->getSize(),
            'caption' => StringNormalizer::nullableTrim($validated['caption'] ?? null),
            'uploaded_by' => (int) $request->user()?->id,
            'created_at' => now(),
        ]);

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

        return Storage::disk('local')->response($attachment->file_path, $attachment->original_name, [
            'Content-Type' => $attachment->mime_type,
            'Cache-Control' => 'private, max-age=3600',
        ]);
    }

    public function destroy(Attachment $attachment, FactoryContextInterface $factoryContext): JsonResponse
    {
        $factoryPrefix = $factoryContext->key().'/attachments/';
        if (str_starts_with($attachment->file_path, $factoryPrefix) && Storage::disk('local')->exists($attachment->file_path)) {
            Storage::disk('local')->delete($attachment->file_path);
        }

        $attachment->delete();

        return ApiResponse::success(null, 'تم حذف الصورة بنجاح');
    }
}
