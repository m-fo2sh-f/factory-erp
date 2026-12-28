import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Printer } from 'lucide-react'
import { useRef, useState } from 'react'
import { apiClient, createIdempotencyKey, extractApiErrorMessage } from '../../../shared/api/client'
import type { PaginatedEnvelope } from '../../../shared/api/types'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { FilterTabs } from '../../../shared/components/FilterTabs'
import { PageHeader } from '../../../shared/components/PageHeader'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { useAuth } from '../../auth/hooks/useAuth'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import { ReturnFormModal } from '../components/ReturnFormModal'
import { ReturnPrintView } from '../components/ReturnPrintView'
import type { ReturnDoc, ReturnType } from '../types'

export function ReturnsPage() {
  const queryClient = useQueryClient()
  const { factoryKey, settings } = useAuth()
  const [tab, setTab] = useState<ReturnType>('sales_return')
  const [modalOpen, setModalOpen] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null)
  const [printingDoc, setPrintingDoc] = useState<ReturnDoc | null>(null)
  const cancelKeysRef = useRef<Map<number, string>>(new Map())

  const listQuery = useQuery({
    queryKey: ['returns', factoryKey, tab],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get<PaginatedEnvelope<ReturnDoc>>('/returns', {
        params: { type: tab, per_page: 50 },
        signal,
      })
      return res.data
    },
    enabled: Boolean(factoryKey),
  })

  const cancelMutation = useMutation({
    mutationFn: (id: number) => {
      const existing = cancelKeysRef.current.get(id)
      const key = existing ?? createIdempotencyKey()
      if (!existing) cancelKeysRef.current.set(id, key)
      return apiClient.post(`/returns/${id}/cancel`, undefined, {
        headers: { 'Idempotency-Key': key },
      })
    },
    onSuccess: async (_res, id) => {
      cancelKeysRef.current.delete(id)
      setConfirmCancelId(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['returns', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
      ])
      setErrorBanner(null)
      setBanner('تم إلغاء المرتجع وعكس أثره بنجاح')
    },
    onError: (err, id) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) cancelKeysRef.current.delete(id)
      setConfirmCancelId(null)
      setErrorBanner(extractApiErrorMessage(err, 'تعذر إلغاء المرتجع'))
    },
  })

  const docs = listQuery.data?.data ?? []

  return (
    <>
      {printingDoc ? <ReturnPrintView doc={printingDoc} settings={settings} /> : null}
      <div className="print-hidden space-y-5">
      <PageHeader
        title="المرتجعات والتوالف"
        description="مرتجعات التجار والموردين مرتبطة بالفاتورة والدفعة الأصلية لضمان دقة التكلفة والربح."
        actions={
          <button
            type="button"
            onClick={() => {
              setBanner(null)
              setErrorBanner(null)
              setModalOpen(true)
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
          >
            <Plus className="h-4 w-4" />
            <span>{tab === 'sales_return' ? 'مرتجع من تاجر' : 'مرتجع لمورد'}</span>
          </button>
        }
      />

      <FilterTabs
        ariaLabel="نوع المرتجعات"
        active={tab}
        onChange={setTab}
        options={[
          { value: 'sales_return', label: 'مرتجعات التجار' },
          { value: 'purchase_return', label: 'مرتجعات الموردين' },
        ]}
      />

      {banner ? <AlertBanner variant="success" message={banner} /> : null}
      {errorBanner ? <AlertBanner variant="error" message={errorBanner} /> : null}

      {listQuery.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          <span>تعذر تحميل فواتير المرتجعات — تحقق من الاتصال بالخادم.</span>
          <button type="button" onClick={() => void listQuery.refetch()} className="rounded border border-red-300 bg-white px-3 py-1 font-semibold text-red-800">
            إعادة المحاولة
          </button>
        </div>
      ) : listQuery.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          جاري تحميل المرتجعات...
        </div>
      ) : docs.length === 0 ? (
        <EmptyState
          title="لا توجد فواتير مرتجع مسجلة"
          description="المرتجع يُسجل مرتبطاً بالفاتورة الأصلية حتى تبقى التكلفة وكشوف الحساب دقيقة."
        />
      ) : (
        <div className="space-y-3">
          {docs.map((doc) => (
            <div key={doc.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold text-slate-900">{doc.party_name}</p>
                    {doc.is_legacy ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                        تاريخي
                      </span>
                    ) : doc.original_invoice_id ? (
                      <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-[#1E3A5F]">
                        مرتبط بفاتورة #{doc.original_invoice_id}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-500">
                    <span className="num-ltr">{doc.return_number}</span> •{' '}
                    <span className="num-ltr">{formatArabicDate(doc.return_date)}</span>
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-left text-xs">
                    <p className="font-bold text-slate-900">
                      <span className="num-ltr">{formatMoney(doc.total_amount)}</span> جنيه
                    </p>
                    {Number(doc.refunded_amount) > 0 ? (
                      <p className="text-emerald-800">
                        رد كاش: <span className="num-ltr">{formatMoney(doc.refunded_amount)}</span>
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPrintingDoc(doc)
                      window.setTimeout(() => window.print(), 50)
                    }}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>طباعة</span>
                  </button>
                  {doc.status === 'posted' ? (
                    confirmCancelId === doc.id ? (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={cancelMutation.isPending}
                          onClick={() => cancelMutation.mutate(doc.id)}
                          className="min-h-9 rounded-lg bg-red-700 px-3 text-xs font-semibold text-white disabled:opacity-60"
                        >
                          تأكيد الإلغاء
                        </button>
                        <button
                          type="button"
                          disabled={cancelMutation.isPending}
                          onClick={() => setConfirmCancelId(null)}
                          className="min-h-9 rounded-lg border border-slate-300 px-2.5 text-xs font-semibold text-slate-700"
                        >
                          تراجع
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={cancelMutation.isPending}
                        onClick={() => setConfirmCancelId(doc.id)}
                        className="min-h-9 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        إلغاء
                      </button>
                    )
                  ) : (
                    <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                      ملغي
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-700">
                {doc.items.map((l) => (
                  <span key={l.id} className="rounded-md bg-slate-100 px-2.5 py-1">
                    {l.item_name}: <strong className="num-ltr">{formatQty(l.quantity)}</strong>{' '}
                    {ITEM_SHORT_UNIT_LABELS[l.item_unit]} ({l.condition === 'good' ? 'سليم' : 'تالف'})
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen ? (
        <ReturnFormModal
          tab={tab}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            setModalOpen(false)
            setBanner('تم تسجيل فاتورة المرتجع وتحديث المخزن والحساب بنجاح')
          }}
        />
      ) : null}
      </div>
    </>
  )
}
