import { Plus } from 'lucide-react'
import { useState } from 'react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { FilterTabs } from '../../../shared/components/FilterTabs'
import { PageHeader } from '../../../shared/components/PageHeader'
import { PaginationControls } from '../../../shared/components/PaginationControls'
import { SearchInput } from '../../../shared/components/SearchInput'
import { PartyLedgerModal } from '../../payments/components/PartyLedgerModal'
import { PartyFormModal } from '../components/PartyFormModal'
import { PartyTable } from '../components/PartyTable'
import { usePartiesQuery } from '../hooks/usePartiesQuery'
import type { PartyItem, PartyType, SupplierCategory } from '../types'
import { getPartyBalanceDisplay } from '../utils/balanceDisplay'

export function PartiesPage() {
  const [activeTab, setActiveTab] = useState<PartyType>('trader')
  const [supplierCategory, setSupplierCategory] = useState<'all' | SupplierCategory>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingParty, setEditingParty] = useState<PartyItem | null>(null)
  const [ledgerParty, setLedgerParty] = useState<PartyItem | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  const query = usePartiesQuery({
    type: activeTab,
    supplier_category: activeTab === 'supplier' && supplierCategory !== 'all' ? supplierCategory : undefined,
    search: search.trim() || undefined,
    page,
    per_page: 25,
  })

  const parties = query.data?.data ?? []
  const summary = query.data?.summary
  const hasSearch = search.trim() !== ''

  const traderTotal = getPartyBalanceDisplay('trader', summary?.total_traders_balance ?? '0.00')
  const supplierTotal = getPartyBalanceDisplay('supplier', summary?.total_suppliers_balance ?? '0.00')

  const openCreate = () => {
    setBanner(null)
    setEditingParty(null)
    setModalOpen(true)
  }

  const openEdit = (party: PartyItem) => {
    setBanner(null)
    setEditingParty(party)
    setModalOpen(true)
  }

  const handleSaved = () => {
    const wasEditing = editingParty !== null
    setModalOpen(false)
    setEditingParty(null)
    setBanner(wasEditing ? 'تم تحديث بيانات الحساب بنجاح' : 'تم إضافة الحساب الجديد بنجاح')
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="التجار والموردون"
        description="إدارة حسابات تجار الملابس الجاهزة وموردي القماش والمستلزمات مع رصيد أول المدة."
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
          >
            <Plus className="h-4 w-4" />
            <span>{activeTab === 'trader' ? 'إضافة تاجر' : 'إضافة مورد'}</span>
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-600">
            إجمالي أرصدة التجار ({traderTotal.caption})
          </p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            <span className="num-ltr">{traderTotal.formattedAbs}</span>{' '}
            <span className="text-xs font-medium text-slate-500">جنيه</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-600">
            إجمالي أرصدة الموردين ({supplierTotal.caption})
          </p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            <span className="num-ltr">{supplierTotal.formattedAbs}</span>{' '}
            <span className="text-xs font-medium text-slate-500">جنيه</span>
          </p>
        </div>
      </div>

      {banner ? <AlertBanner variant="success" message={banner} /> : null}
      {query.isError ? (
        <AlertBanner variant="error" message="تعذر تحميل قائمة الحسابات من الكمبيوتر الرئيسي للمصنع" />
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs
          ariaLabel="تصفية حسب نوع الحساب"
          active={activeTab}
          onChange={(val) => {
            setActiveTab(val)
            setPage(1)
            setBanner(null)
          }}
          options={[
            { value: 'trader', label: 'التجار' },
            { value: 'supplier', label: 'الموردون' },
          ]}
        />
        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val)
            setPage(1)
          }}
          placeholder="ابحث بالاسم أو رقم التليفون..."
          label="بحث في الحسابات"
        />
      </div>

      {activeTab === 'supplier' ? (
        <FilterTabs
          ariaLabel="تخصص المورد"
          active={supplierCategory}
          onChange={(val) => {
            setSupplierCategory(val)
            setPage(1)
          }}
          options={[
            { value: 'all', label: 'كل الموردين' },
            { value: 'fabric', label: 'موردو القماش' },
            { value: 'supplies', label: 'موردو المستلزمات والتغليف' },
            { value: 'general', label: 'عام' },
          ]}
        />
      ) : null}

      {query.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          جاري تحميل الحسابات...
        </div>
      ) : parties.length === 0 ? (
        hasSearch ? (
          <EmptyState
            title="لا توجد نتائج مطابقة للبحث"
            description="تأكد من كتابة الاسم أو رقم التليفون بشكل صحيح أو امسح البحث لعرض الكل."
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
        ) : (
          <EmptyState
            title={activeTab === 'trader' ? 'لا يوجد تجار مسجلون بعد' : 'لا يوجد موردون مسجلون بعد'}
            description="أضف أول حساب لبدء تسجيل الفواتير والدفعات وكشف الحساب."
            action={
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
              >
                <Plus className="h-4 w-4" />
                <span>{activeTab === 'trader' ? 'إضافة أول تاجر' : 'إضافة أول مورد'}</span>
              </button>
            }
          />
        )
      ) : (
        <>
          <PartyTable parties={parties} onEdit={openEdit} onOpenLedger={setLedgerParty} />
          <PaginationControls meta={query.data?.meta} onPageChange={setPage} />
        </>
      )}

      {modalOpen ? (
        <PartyFormModal
          key={editingParty ? `edit-${editingParty.id}` : `new-${activeTab}`}
          defaultType={activeTab}
          editingParty={editingParty}
          onClose={() => setModalOpen(false)}
          onSaved={handleSaved}
        />
      ) : null}

      {ledgerParty ? (
        <PartyLedgerModal
          key={`ledger-${ledgerParty.id}`}
          party={ledgerParty}
          onClose={() => setLedgerParty(null)}
        />
      ) : null}
    </div>
  )
}
