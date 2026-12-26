import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { apiClient, createIdempotencyKey, extractApiErrorMessage } from '../../../shared/api/client'
import type { ApiEnvelope } from '../../../shared/api/types'
import { compressImageToJpeg } from '../../../shared/utils/compressImage'
import { useAuth } from '../../auth/hooks/useAuth'

type AttachableType = 'purchase_invoice' | 'sales_invoice' | 'payment' | 'return' | 'expense'

interface AttachmentItem {
  id: number
  original_name: string | null
  caption: string | null
  size_bytes: number
}

function AuthenticatedThumbnail({ attachmentId, alt }: { attachmentId: number; alt: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    let objectUrl: string | null = null
    apiClient
      .get<Blob>(`/attachments/${attachmentId}/file`, {
        responseType: 'blob',
        signal: controller.signal,
      })
      .then((res) => {
        if (!active) return
        objectUrl = URL.createObjectURL(res.data)
        setFailed(false)
        setUrl(objectUrl)
      })
      .catch(() => {
        if (active && !controller.signal.aborted) {
          setFailed(true)
        }
      })

    return () => {
      active = false
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [attachmentId])

  if (failed) {
    return (
      <div className="flex h-20 w-20 items-center justify-center rounded-lg border border-red-200 bg-red-50 px-1 text-center text-[10px] text-red-700">
        تعذر التحميل
      </div>
    )
  }

  if (!url) {
    return <div className="flex h-20 w-20 items-center justify-center rounded-lg bg-slate-100 text-[10px] text-slate-500">تحميل...</div>
  }

  return (
    <a href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-slate-200">
      <img src={url} alt={alt} className="h-20 w-20 object-cover" />
    </a>
  )
}

interface AttachmentsPanelProps {
  attachableType: AttachableType
  attachableId: number
}

export function AttachmentsPanel({ attachableType, attachableId }: AttachmentsPanelProps) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [lastFailedFile, setLastFailedFile] = useState<File | null>(null)
  const uploadIdemKeyRef = useRef<{ fileKey: string; key: string } | null>(null)

  const listQuery = useQuery({
    queryKey: ['attachments', factoryKey, attachableType, attachableId],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get<ApiEnvelope<AttachmentItem[]>>('/attachments', {
        params: { attachable_type: attachableType, attachable_id: attachableId },
        signal,
      })
      return res.data.data
    },
    enabled: Boolean(factoryKey),
  })

  const uploadMutation = useMutation({
    mutationFn: async (rawFile: File) => {
      const lowerName = rawFile.name.toLowerCase()
      const isHeic =
        rawFile.type === 'image/heic' ||
        rawFile.type === 'image/heif' ||
        lowerName.endsWith('.heic') ||
        lowerName.endsWith('.heif')
      if (isHeic) {
        setLastFailedFile(null)
        throw new Error('صيغة صور آيفون (HEIC/HEIF) غير مدعومة — التقط الصورة بصيغة JPG أو PNG أو حوّلها قبل الرفع')
      }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(rawFile.type)) {
        setLastFailedFile(null)
        throw new Error('يرجى اختيار صورة بصيغة JPG أو PNG أو WebP فقط')
      }
      if (rawFile.size > 15 * 1024 * 1024) {
        setLastFailedFile(null)
        throw new Error('حجم الصورة الأصلي كبير جداً (الحد الأقصى 15 ميجابايت)')
      }
      const fileSig = `${rawFile.name}:${rawFile.size}:${rawFile.lastModified}`
      const idemKey =
        uploadIdemKeyRef.current?.fileKey === fileSig
          ? uploadIdemKeyRef.current.key
          : createIdempotencyKey()
      uploadIdemKeyRef.current = { fileKey: fileSig, key: idemKey }

      setUploadProgress(10)
      const compressed = await compressImageToJpeg(rawFile)
      if (compressed.size > 10 * 1024 * 1024) {
        throw new Error('حجم الصورة بعد الضغط لا يزال أكبر من 10 ميجابايت')
      }
      const formData = new FormData()
      formData.append('attachable_type', attachableType)
      formData.append('attachable_id', String(attachableId))
      formData.append('file', compressed)
      await apiClient.post('/attachments', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'Idempotency-Key': idemKey,
        },
        timeout: 45000,
        onUploadProgress: (evt) => {
          if (evt.total && evt.total > 0) {
            setUploadProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)))
          }
        },
      })
    },
    onSuccess: async () => {
      uploadIdemKeyRef.current = null
      setError(null)
      setLastFailedFile(null)
      setUploadProgress(null)
      await queryClient.invalidateQueries({
        queryKey: ['attachments', factoryKey, attachableType, attachableId],
      })
    },
    onError: (err, rawFile) => {
      setUploadProgress(null)
      const isAxios = Boolean(err && typeof err === 'object' && 'isAxiosError' in err)
      const status = (err as { response?: { status?: number } })?.response?.status
      const isRetryable = isAxios && (!status || status >= 500)
      setLastFailedFile(isRetryable ? rawFile : null)
      if (!isRetryable) {
        uploadIdemKeyRef.current = null
      }
      setError(
        err instanceof Error && !isAxios
          ? err.message
          : extractApiErrorMessage(err, 'تعذر رفع الصورة'),
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiClient.delete(`/attachments/${id}`),
    onSuccess: async () => {
      setConfirmDeleteId(null)
      setError(null)
      await queryClient.invalidateQueries({
        queryKey: ['attachments', factoryKey, attachableType, attachableId],
      })
    },
    onError: (err) => {
      setConfirmDeleteId(null)
      setError(extractApiErrorMessage(err, 'تعذر حذف الصورة'))
    },
  })

  const items = listQuery.data ?? []

  return (
    <div className="print-hidden space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-slate-800">صور الفاتورة / الإيصال ({items.length})</p>
        <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100">
          <Camera className="h-3.5 w-3.5" />
          <span>{uploadMutation.isPending ? 'جاري الضغط والرفع...' : 'تصوير / رفع صورة'}</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={uploadMutation.isPending}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) uploadMutation.mutate(file)
            }}
          />
        </label>
      </div>

      {uploadProgress !== null ? (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full bg-[#1E3A5F] transition-all"
            style={{ width: `${uploadProgress}%` }}
          />
        </div>
      ) : null}

      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-red-700">
          <span>{error}</span>
          {lastFailedFile ? (
            <button
              type="button"
              disabled={uploadMutation.isPending}
              onClick={() => uploadMutation.mutate(lastFailedFile)}
              className="rounded border border-red-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-50"
            >
              إعادة المحاولة
            </button>
          ) : null}
        </div>
      ) : null}

      {listQuery.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          <span>تعذر تحميل المرفقات الحالية — تأكد من الاتصال.</span>
          <button
            type="button"
            onClick={() => void listQuery.refetch()}
            className="rounded border border-red-300 bg-white px-2 py-0.5 font-semibold text-red-800"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : null}

      {items.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {items.map((item) => (
            <div key={item.id} className="relative">
              <AuthenticatedThumbnail attachmentId={item.id} alt={item.caption ?? item.original_name ?? 'مرفق'} />
              {confirmDeleteId === item.id ? (
                <div className="absolute inset-x-0 bottom-0 flex gap-0.5 rounded-b-lg bg-black/75 p-1">
                  <button
                    type="button"
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(item.id)}
                    className="flex-1 rounded bg-red-600 py-0.5 text-[9px] font-bold text-white disabled:opacity-60"
                  >
                    حذف
                  </button>
                  <button
                    type="button"
                    disabled={deleteMutation.isPending}
                    onClick={() => setConfirmDeleteId(null)}
                    className="flex-1 rounded bg-slate-200 py-0.5 text-[9px] font-bold text-slate-800"
                  >
                    لا
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  aria-label="حذف الصورة"
                  disabled={deleteMutation.isPending}
                  onClick={() => setConfirmDeleteId(item.id)}
                  className="absolute -top-1.5 -left-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-red-700 shadow-xs hover:bg-red-50 disabled:opacity-60"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
