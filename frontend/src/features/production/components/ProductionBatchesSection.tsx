import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { createIdempotencyKey, extractApiErrorMessage } from '../../../shared/api/client'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { PaginationControls } from '../../../shared/components/PaginationControls'
import { formatQtyForUnit } from '../../../shared/utils/dozenDisplay'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { useAuth } from '../../auth/hooks/useAuth'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import { cancelProductionBatchRequest, fetchProductionBatches } from '../api/productionApi'
import { ProductionBatchFormModal } from './ProductionBatchFormModal'

export function ProductionBatchesSection() {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [page, setPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null)
  const cancelKeysRef = useRef<Map<number, string>>(new Map())

  const listQuery = useQuery({
    queryKey: ['production-batches', factoryKey, page],
    queryFn: ({ signal }) => fetchProductionBatches(page, signal),
    enabled: Boolean(factoryKey),
  })

  const cancelMutation = useMutation({
    mutationFn: (id: number) => {
      const existing = cancelKeysRef.current.get(id)
      const key = existing ?? createIdempotencyKey()
      if (!existing) cancelKeysRef.current.set(id, key)
      return cancelProductionBatchRequest(id, key)
    },
    onSuccess: async (cancelled, id) => {
      cancelKeysRef.current.delete(id)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['production-batches', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
      ])
      setConfirmCancelId(null)
      setErrorBanner(null)
      setBanner(`تم إلغاء إذن التقفيل ${cancelled.batch_code} واسترجاع الخامات للمخزن`)
    },
    onError: (err, id) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) cancelKeysRef.current.delete(id)
      setErrorBanner(extractApiErrorMessage(err, 'تعذر إلغاء إذن التقفيل'))
    },
  })

  const batches = listQuery.data?.data ?? []

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => {
            setBanner(null)
            setModalOpen(true)
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
        >
          <Plus className="h-4 w-4" />
          <span>تسجيل تقفيل شيفت</span>
        </button>
      </div>

      {banner ? <AlertBanner variant="success" message={banner} /> : null}
      {errorBanner ? <AlertBanner variant="error" message={errorBanner} /> : null}

      {listQuery.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          <span>تعذر تحميل أذون التقفيل — تحقق من الاتصال بالخادم.</span>
          <button type="button" onClick={() => void listQuery.refetch()} className="rounded border border-red-300 bg-white px-3 py-1 font-semibold text-red-800">
            إعادة المحاولة
          </button>
        </div>
      ) : listQuery.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          جاري تحميل أذون التقفيل...
        </div>
      ) : batches.length === 0 ? (
        <EmptyState
          title="لا توجد أذون تقفيل مسجلة بعد"
          description="سجل كمية الشغل المتقفل في الشيفت ليُخصم القماش والتغليف تلقائياً ويدخل التام المخزن."
        />
      ) : (
        <>
          <div className="space-y-3">
            {batches.map((b) => (
              <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">
                      {b.finished_item_name} —{' '}
                      {formatQtyForUnit(b.produced_quantity, b.finished_item_unit, ITEM_SHORT_UNIT_LABELS[b.finished_item_unit], 12, true)}
                    </p>
                    <p className="text-xs text-slate-500">
                      <span className="num-ltr">{b.batch_code}</span> •{' '}
                      <span className="num-ltr">{formatArabicDate(b.batch_date)}</span>
                      {Number(b.waste_kg) > 0 ? (
                        <>
                          {' '}• هالك: <span className="num-ltr">{formatQty(b.waste_kg)}</span> كيلو
                        </>
                      ) : null}
                    </p>
                  </div>
                  <div className="text-left text-xs">
                    <p className="font-bold text-slate-900">
                      تكلفة الخام: <span className="num-ltr">{formatMoney(b.total_material_cost)}</span> جنيه
                    </p>
                    <p className="text-slate-600">
                      الوحدة: <span className="num-ltr">{formatMoney(b.unit_cost)}</span> جنيه
                    </p>
                  </div>
                </div>
                {b.status === 'posted' ? (
                  <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-2">
                    {confirmCancelId === b.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700"
                        >
                          تراجع
                        </button>
                        <button
                          type="button"
                          disabled={cancelMutation.isPending}
                          onClick={() => cancelMutation.mutate(b.id)}
                          className="min-h-9 rounded-lg bg-red-700 px-3 text-xs font-semibold text-white"
                        >
                          تأكيد الإلغاء
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(b.id)}
                        className="min-h-9 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        إلغاء الإذن
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="mt-2 inline-flex rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                    ملغي
                  </span>
                )}
              </div>
            ))}
          </div>
          <PaginationControls meta={listQuery.data?.meta} onPageChange={setPage} />
        </>
      )}

      {modalOpen ? (
        <ProductionBatchFormModal
          onClose={() => setModalOpen(false)}
          onSaved={(code) => {
            setModalOpen(false)
            setBanner(`تم تسجيل تقفيل الشيفت ${code} وإضافة المنتج التام للمخزن`)
          }}
        />
      ) : null}
    </div>
  )
}
