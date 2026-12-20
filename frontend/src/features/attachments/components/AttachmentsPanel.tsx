import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { apiClient, extractApiErrorMessage } from '../../../shared/api/client'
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

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    apiClient
      .get<Blob>(`/attachments/${attachmentId}/file`, { responseType: 'blob' })
      .then((res) => {
        if (!active) return
        objectUrl = URL.createObjectURL(res.data)
        setUrl(objectUrl)
      })
      .catch(() => {})

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [attachmentId])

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
      const compressed = await compressImageToJpeg(rawFile)
      const formData = new FormData()
      formData.append('attachable_type', attachableType)
      formData.append('attachable_id', String(attachableId))
      formData.append('file', compressed)
      await apiClient.post('/attachments', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    },
    onSuccess: async () => {
      setError(null)
      await queryClient.invalidateQueries({
        queryKey: ['attachments', factoryKey, attachableType, attachableId],
      })
    },
    onError: (err) => setError(extractApiErrorMessage(err, 'تعذر رفع الصورة')),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiClient.delete(`/attachments/${id}`),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['attachments', factoryKey, attachableType, attachableId],
      })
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
            capture="environment"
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

      {error ? <p className="text-xs font-semibold text-red-700">{error}</p> : null}

      {items.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {items.map((item) => (
            <div key={item.id} className="relative">
              <AuthenticatedThumbnail attachmentId={item.id} alt={item.caption ?? item.original_name ?? 'مرفق'} />
              <button
                type="button"
                aria-label="حذف الصورة"
                onClick={() => deleteMutation.mutate(item.id)}
                className="absolute -top-1.5 -left-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-red-700 shadow-xs hover:bg-red-50"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
