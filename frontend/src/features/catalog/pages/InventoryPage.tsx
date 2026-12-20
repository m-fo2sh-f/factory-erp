import { AlertTriangle, Plus } from 'lucide-react'
import { useState } from 'react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { FilterTabs } from '../../../shared/components/FilterTabs'
import { PageHeader } from '../../../shared/components/PageHeader'
import { PaginationControls } from '../../../shared/components/PaginationControls'
import { SearchInput } from '../../../shared/components/SearchInput'
import { ProductionBatchesSection } from '../../production/components/ProductionBatchesSection'
import { ShopFloorIssuesSection } from '../../production/components/ShopFloorIssuesSection'
import { StockAdjustmentsSection } from '../../production/components/StockAdjustmentsSection'
import { ItemFormModal } from '../components/ItemFormModal'
import { ItemLotsModal } from '../components/ItemLotsModal'
import { ItemMovementsModal } from '../components/ItemMovementsModal'
import { ItemTable } from '../components/ItemTable'
import { PackagingDefaultsModal } from '../components/PackagingDefaultsModal'
import { useItemsQuery } from '../hooks/useItemsQuery'
import type { CatalogItem, ItemType } from '../types'

type SectionTab = 'items' | 'production' | 'issues' | 'adjustments'
type TypeTab = 'all' | ItemType

export function InventoryPage() {
  const [sectionTab, setSectionTab] = useState<SectionTab>('items')
  const [typeTab, setTypeTab] = useState<TypeTab>('all')
  const [lowStockOnly, setLowStockOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null)
  const [packagingItem, setPackagingItem] = useState<CatalogItem | null>(null)
  const [lotsItem, setLotsItem] = useState<CatalogItem | null>(null)
  const [movementsItem, setMovementsItem] = useState<CatalogItem | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  const query = useItemsQuery({
    type: typeTab === 'all' ? undefined : typeTab,
    low_stock: lowStockOnly || undefined,
    search: search.trim() || undefined,
    page,
    per_page: 25,
  })

  const items = query.data?.data ?? []
  const summary = query.data?.summary
  const defaultNewType: ItemType = typeTab === 'all' ? 'fabric' : typeTab
  const hasSearch = search.trim() !== ''

  const openCreate = () => {
    setBanner(null)
    setEditingItem(null)
    setModalOpen(true)
  }

  const openEdit = (item: CatalogItem) => {
    setBanner(null)
    setEditingItem(item)
    setModalOpen(true)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="المخزن والتشغيل"
        description="إدارة الأصناف والنواقص، تقفيل الشيفت، صرف الخيوط للصالة، وتسوية الجرد والتوالف."
        actions={
          sectionTab === 'items' ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة صنف</span>
            </button>
          ) : null
        }
      />

      <FilterTabs
        ariaLabel="أقسام المخزن والتشغيل"
        active={sectionTab}
        onChange={setSectionTab}
        options={[
          { value: 'items', label: 'الأصناف والأرصدة' },
          { value: 'production', label: 'تقفيل الشيفت' },
          { value: 'issues', label: 'صرف للصالة' },
          { value: 'adjustments', label: 'تسوية جرد وتوالف' },
        ]}
      />

      {sectionTab === 'production' ? (
        <ProductionBatchesSection />
      ) : sectionTab === 'issues' ? (
        <ShopFloorIssuesSection />
      ) : sectionTab === 'adjustments' ? (
        <StockAdjustmentsSection />
      ) : (
        <>
          {banner ? <AlertBanner variant="success" message={banner} /> : null}
          {query.isError ? (
            <AlertBanner variant="error" message="تعذر تحميل قائمة الأصناف من الكمبيوتر الرئيسي للمصنع" />
          ) : null}

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <FilterTabs
              ariaLabel="تصفية حسب نوع الصنف"
              active={typeTab}
              onChange={(val) => {
                setTypeTab(val)
                setPage(1)
                setBanner(null)
              }}
              options={[
                { value: 'all', label: 'الكل', count: summary?.total_items },
                { value: 'fabric', label: 'قماش', count: summary?.fabric_count },
                { value: 'supply', label: 'مستلزمات وتغليف', count: summary?.supply_count },
                { value: 'finished', label: 'منتج تام', count: summary?.finished_count },
              ]}
            />

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="button"
                aria-pressed={lowStockOnly}
                onClick={() => {
                  setLowStockOnly((prev) => !prev)
                  setPage(1)
                }}
                className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  lowStockOnly
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <AlertTriangle className="h-4 w-4" />
                <span>
                  النواقص فقط
                  {summary?.low_stock_count ? ` (${summary.low_stock_count})` : ''}
                </span>
              </button>
              <SearchInput
                value={search}
                onChange={(val) => {
                  setSearch(val)
                  setPage(1)
                }}
                placeholder="ابحث باسم الصنف أو الكود..."
                label="بحث في الأصناف"
              />
            </div>
          </div>

          {query.isLoading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              جاري تحميل الأصناف...
            </div>
          ) : items.length === 0 ? (
            hasSearch ? (
              <EmptyState
                title="لا توجد أصناف مطابقة للبحث"
                description="تأكد من كتابة اسم الصنف أو امسح البحث لعرض جميع الأصناف."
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
            ) : lowStockOnly ? (
              <EmptyState
                title="ممتاز — لا توجد نواقص في المخزن حالياً"
                description="جميع الأصناف النشطة التي لها حد تنبيه متوفرة بكمية كافية."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setLowStockOnly(false)
                      setPage(1)
                    }}
                    className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    عرض كل الأصناف
                  </button>
                }
              />
            ) : (
              <EmptyState
                title="لا توجد أصناف مسجلة بعد"
                description="أضف أصناف القماش والمستلزمات والملابس الجاهزة لبدء الفواتير والتشغيل."
                action={
                  <button
                    type="button"
                    onClick={openCreate}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>إضافة أول صنف</span>
                  </button>
                }
              />
            )
          ) : (
            <>
              <ItemTable
                items={items}
                onEdit={openEdit}
                onConfigurePackaging={(item) => {
                  setBanner(null)
                  setPackagingItem(item)
                }}
                onViewLots={(item) => setLotsItem(item)}
                onViewMovements={(item) => setMovementsItem(item)}
              />
              <PaginationControls meta={query.data?.meta} onPageChange={setPage} />
            </>
          )}
        </>
      )}

      {modalOpen ? (
        <ItemFormModal
          key={editingItem ? `edit-${editingItem.id}` : `new-${defaultNewType}`}
          defaultType={defaultNewType}
          editingItem={editingItem}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            const wasEditing = editingItem !== null
            setModalOpen(false)
            setEditingItem(null)
            setBanner(wasEditing ? 'تم تحديث بيانات الصنف بنجاح' : 'تم إضافة الصنف بنجاح')
          }}
        />
      ) : null}

      {packagingItem ? (
        <PackagingDefaultsModal
          key={`pkg-${packagingItem.id}`}
          finishedItem={packagingItem}
          onClose={() => setPackagingItem(null)}
          onSaved={() => {
            setPackagingItem(null)
            setBanner('تم حفظ تغليف الموديل بنجاح')
          }}
        />
      ) : null}

      {lotsItem ? (
        <ItemLotsModal key={`lots-${lotsItem.id}`} item={lotsItem} onClose={() => setLotsItem(null)} />
      ) : null}

      {movementsItem ? (
        <ItemMovementsModal
          key={`mv-${movementsItem.id}`}
          item={movementsItem}
          onClose={() => setMovementsItem(null)}
        />
      ) : null}
    </div>
  )
}
