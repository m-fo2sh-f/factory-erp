import { Plus } from 'lucide-react'
import { useState } from 'react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { FilterTabs } from '../../../shared/components/FilterTabs'
import { PaginationControls } from '../../../shared/components/PaginationControls'
import { SearchInput } from '../../../shared/components/SearchInput'
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue'
import { useCancelPurchaseInvoice } from '../hooks/useCancelPurchaseInvoice'
import { usePurchaseInvoicesQuery } from '../hooks/usePurchaseInvoicesQuery'
import type { PurchaseInvoice, PurchaseInvoiceStatus } from '../types'
import { PurchaseInvoiceDetailModal } from './PurchaseInvoiceDetailModal'
import { PurchaseInvoiceFormModal } from './PurchaseInvoiceFormModal'
import { PurchaseInvoiceTable } from './PurchaseInvoiceTable'
import { PurchaseSummaryCards } from './PurchaseSummaryCards'

type StatusTab = 'all' | PurchaseInvoiceStatus

export function PurchasesSection() {
  const [statusTab, setStatusTab] = useState<StatusTab>('all')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim(), 250)
  const [page, setPage] = useState(1)
  const [formOpen, setFormOpen] = useState(false)
  const [copySource, setCopySource] = useState<PurchaseInvoice | null>(null)
  const [selectedInvoice, setSelectedInvoice] = useState<PurchaseInvoice | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  const query = usePurchaseInvoicesQuery({
    status: statusTab === 'all' ? undefined : statusTab,
    search: debouncedSearch || undefined,
    page,
    per_page: 25,
  })

  const { cancelInvoice, isCancelling, cancelError, clearCancelError } = useCancelPurchaseInvoice(
    (cancelled) => {
      setSelectedInvoice(cancelled)
      setBanner(`تم إلغاء فاتورة الشراء ${cancelled.invoice_number} وعكس أثرها بنجاح`)
    },
  )

  const invoices = query.data?.data ?? []
  const hasSearch = search.trim() !== ''

  const openNew = () => {
    setBanner(null)
    setCopySource(null)
    setFormOpen(true)
  }

  const openCopy = (invoice: PurchaseInvoice) => {
    setSelectedInvoice(null)
    clearCancelError()
    setBanner(null)
    setCopySource(invoice)
    setFormOpen(true)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <PurchaseSummaryCards summary={query.data?.summary} />

        <button
          type="button"
          onClick={openNew}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
        >
          <Plus className="h-4 w-4" />
          <span>فاتورة شراء جديدة</span>
        </button>
      </div>

      {banner ? <AlertBanner variant="success" message={banner} /> : null}
      {query.isError ? (
        <AlertBanner variant="error" message="تعذر تحميل فواتير المشتريات من الكمبيوتر الرئيسي للمصنع" />
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs
          ariaLabel="تصفية فواتير الشراء حسب الحالة"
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
          placeholder="ابحث باسم المورد أو رقم الفاتورة..."
          label="بحث في فواتير الشراء"
        />
      </div>

      {query.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          جاري تحميل فواتير الشراء...
        </div>
      ) : invoices.length === 0 ? (
        hasSearch ? (
          <EmptyState
            title="لا توجد فواتير مطابقة للبحث"
            description="تأكد من اسم المورد أو رقم الفاتورة أو امسح البحث لعرض الكل."
            action={
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setPage(1)
                }}
                className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                مسح البحث
              </button>
            }
          />
        ) : statusTab !== 'all' ? (
          <EmptyState
            title={statusTab === 'cancelled' ? 'لا توجد فواتير ملغاة' : 'لا توجد فواتير معتمدة'}
            description="يمكنك عرض كل الفواتير المسجلة أو تسجيل فاتورة شراء جديدة."
            action={
              <button
                type="button"
                onClick={() => {
                  setStatusTab('all')
                  setPage(1)
                }}
                className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                عرض كل الفواتير
              </button>
            }
          />
        ) : (
          <EmptyState
            title="لا توجد فواتير شراء مسجلة بعد"
            description="سجل أول فاتورة مورد ليُضاف القماش أو المستلزمات للمخزن ويُرحّل الحساب تلقائياً."
            action={
              <button
                type="button"
                onClick={openNew}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
              >
                <Plus className="h-4 w-4" />
                <span>تسجيل أول فاتورة شراء</span>
              </button>
            }
          />
        )
      ) : (
        <>
          <PurchaseInvoiceTable
            invoices={invoices}
            onView={(inv) => {
              clearCancelError()
              setSelectedInvoice(inv)
            }}
          />
          <PaginationControls meta={query.data?.meta} onPageChange={setPage} />
        </>
      )}

      {formOpen ? (
        <PurchaseInvoiceFormModal
          key={copySource ? `copy-${copySource.id}` : 'new-purchase'}
          copyFrom={copySource}
          onClose={() => setFormOpen(false)}
          onSaved={(saved) => {
            setFormOpen(false)
            setCopySource(null)
            setSelectedInvoice(saved)
            setBanner(`تم حفظ فاتورة الشراء ${saved.invoice_number} وإضافة البضاعة للمخزن بنجاح`)
          }}
        />
      ) : null}

      {selectedInvoice ? (
        <PurchaseInvoiceDetailModal
          invoice={selectedInvoice}
          isCancelling={isCancelling}
          cancelError={cancelError}
          onCancelInvoice={() => cancelInvoice(selectedInvoice.id)}
          onCopyReplacement={openCopy}
          onClose={() => {
            setSelectedInvoice(null)
            clearCancelError()
          }}
        />
      ) : null}
    </div>
  )
}
