import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { createIdempotencyKey, extractApiErrorMessage } from '../../../shared/api/client'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { FilterTabs } from '../../../shared/components/FilterTabs'
import { PaginationControls } from '../../../shared/components/PaginationControls'
import { SearchInput } from '../../../shared/components/SearchInput'
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue'
import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'
import { useAuth } from '../../auth/hooks/useAuth'
import { PURCHASE_STATUS_LABELS, type PurchaseInvoiceStatus } from '../../purchases/types'
import { cancelSalesInvoiceRequest, fetchSalesInvoices } from '../api/salesApi'
import type { SalesInvoice } from '../types'
import { SalesInvoiceDetailModal } from './SalesInvoiceDetailModal'
import { SalesInvoiceFormModal } from './SalesInvoiceFormModal'

export function SalesSection() {
  const queryClient = useQueryClient()
  const { factoryKey, settings } = useAuth()

  const [statusTab, setStatusTab] = useState<'all' | PurchaseInvoiceStatus>('all')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim(), 250)
  const [page, setPage] = useState(1)
  const [banner, setBanner] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [copySource, setCopySource] = useState<SalesInvoice | null>(null)
  const [selected, setSelected] = useState<SalesInvoice | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const cancelKeysRef = useRef<Map<number, string>>(new Map())

  const listQuery = useQuery({
    queryKey: ['sales-invoices', factoryKey, { status: statusTab, search: debouncedSearch, page }],
    queryFn: ({ signal }) =>
      fetchSalesInvoices(
        {
          status: statusTab === 'all' ? undefined : statusTab,
          search: debouncedSearch || undefined,
          page,
          per_page: 25,
        },
        signal,
      ),
    enabled: Boolean(factoryKey),
  })

  const cancelMutation = useMutation({
    mutationFn: (id: number) => {
      const existing = cancelKeysRef.current.get(id)
      const key = existing ?? createIdempotencyKey()
      if (!existing) cancelKeysRef.current.set(id, key)
      return cancelSalesInvoiceRequest(id, key)
    },
    onSuccess: async (cancelled, id) => {
      cancelKeysRef.current.delete(id)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-invoices', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['payments', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
      ])
      setSelected(cancelled)
      setConfirmCancel(false)
      setCancelError(null)
      setBanner(`تم إلغاء فاتورة البيع رقم ${cancelled.invoice_number} وإرجاع البضاعة للمخزن`)
    },
    onError: (err, id) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) cancelKeysRef.current.delete(id)
      setCancelError(extractApiErrorMessage(err, 'تعذر إلغاء فاتورة البيع'))
    },
  })

  const invoices = listQuery.data?.data ?? []
  const summary = listQuery.data?.summary

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-600">إجمالي المبيعات المعتمدة</p>
            <p className="mt-1 text-xl font-bold text-slate-900">
              <span className="num-ltr">{formatMoney(summary?.total_posted_amount ?? '0.00')}</span>{' '}
              <span className="text-xs font-medium text-slate-500">جنيه</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-600">عدد الفواتير</p>
            <p className="mt-1 text-sm font-bold text-slate-900">
              معتمدة: <span className="num-ltr">{summary?.posted_count ?? 0}</span> — ملغاة:{' '}
              <span className="num-ltr">{summary?.cancelled_count ?? 0}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setCopySource(null)
            setSelected(null)
            setFormOpen(true)
          }}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
        >
          <Plus className="h-4 w-4" />
          <span>فاتورة بيع جديدة</span>
        </button>
      </div>

      {banner ? <AlertBanner variant="success" message={banner} /> : null}
      {listQuery.isError ? (
        <AlertBanner variant="error" message="تعذر تحميل فواتير المبيعات من الكمبيوتر الرئيسي للمصنع" />
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs
          ariaLabel="حالة فواتير البيع"
          active={statusTab}
          onChange={(val) => {
            setStatusTab(val)
            setPage(1)
          }}
          options={[
            { value: 'all', label: 'الكل' },
            { value: 'posted', label: 'معتمدة' },
            { value: 'cancelled', label: 'ملغاة' },
          ]}
        />
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val)
            setPage(1)
          }}
          placeholder="ابحث باسم التاجر أو رقم الفاتورة..."
          label="بحث في فواتير البيع"
        />
      </div>

      {listQuery.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          جاري تحميل فواتير البيع...
        </div>
      ) : invoices.length === 0 ? (
        <EmptyState
          title={statusTab === 'cancelled' ? 'لا توجد فواتير بيع ملغاة' : 'لا توجد فواتير بيع مسجلة بعد'}
          description="سجل أول فاتورة تاجر بالدستة أو القطعة مع عدد الطرود وحساب الرصيد السابق."
        />
      ) : (
        <>
          <div className="space-y-3">
            {invoices.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
                <div>
                  <p className="font-bold text-slate-900">{inv.trader_name}</p>
                  <p className="text-xs text-slate-500">
                    فاتورة رقم <span className="num-ltr">{inv.invoice_number}</span> •{' '}
                    <span className="num-ltr">{formatArabicDate(inv.invoice_date)}</span>
                    {inv.packages_count ? ` • ${inv.packages_count} طرد` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-left">
                    <p className="font-bold text-slate-900">
                      <span className="num-ltr">{formatMoney(inv.total_amount)}</span> جنيه
                    </p>
                    <p className="text-xs text-slate-500">{PURCHASE_STATUS_LABELS[inv.status]}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmCancel(false)
                      setCancelError(null)
                      setSelected(inv)
                    }}
                    className="min-h-10 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    التفاصيل
                  </button>
                </div>
              </div>
            ))}
          </div>
          <PaginationControls meta={listQuery.data?.meta} onPageChange={setPage} />
        </>
      )}

      {formOpen ? (
        <SalesInvoiceFormModal
          copyFrom={copySource}
          onClose={() => setFormOpen(false)}
          onSaved={(saved) => {
            setFormOpen(false)
            setSelected(saved)
            setBanner(`تم حفظ فاتورة البيع رقم ${saved.invoice_number} وخصم البضاعة من المخزن بنجاح`)
          }}
        />
      ) : null}

      {selected ? (
        <SalesInvoiceDetailModal
          invoice={selected}
          settings={settings}
          confirmCancel={confirmCancel}
          cancelError={cancelError}
          isCancelling={cancelMutation.isPending}
          onToggleConfirmCancel={setConfirmCancel}
          onConfirmCancel={() => cancelMutation.mutate(selected.id)}
          onCopy={() => {
            setCopySource(selected)
            setSelected(null)
            setFormOpen(true)
          }}
          onClose={() => {
            setSelected(null)
            setConfirmCancel(false)
          }}
        />
      ) : null}
    </div>
  )
}
