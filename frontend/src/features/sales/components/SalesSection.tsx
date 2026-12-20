import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Plus, Printer, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { extractApiErrorMessage } from '../../../shared/api/client'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { FilterTabs } from '../../../shared/components/FilterTabs'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { PaginationControls } from '../../../shared/components/PaginationControls'
import { SearchInput } from '../../../shared/components/SearchInput'
import { SelectField } from '../../../shared/components/SelectField'
import { compareDecimal, mulDecimal, subDecimal, sumDecimal } from '../../../shared/utils/decimalCalc'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { isNonNegativeMoney, isPositiveQty } from '../../../shared/utils/validation'
import { AttachmentsPanel } from '../../attachments/components/AttachmentsPanel'
import { useAuth } from '../../auth/hooks/useAuth'
import { useItemsQuery } from '../../catalog/hooks/useItemsQuery'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import { usePartiesQuery } from '../../parties/hooks/usePartiesQuery'
import { getPartyBalanceDisplay } from '../../parties/utils/balanceDisplay'
import { fetchSupplierLastPrice } from '../../purchases/api/purchasesApi'
import {
  PAYMENT_METHOD_LABELS,
  PURCHASE_STATUS_LABELS,
  type ImmediatePaymentMethod,
  type PurchaseInvoiceStatus,
} from '../../purchases/types'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import {
  cancelSalesInvoiceRequest,
  createSalesInvoiceRequest,
  fetchSalesInvoices,
} from '../api/salesApi'
import { STOCK_BUCKET_LABELS, type SalesInvoice, type SalesStockBucket } from '../types'

interface SalesLineState {
  item_id: string
  stock_bucket: SalesStockBucket
  quantity: string
  unit_price: string
}

const PAYMENT_OPTIONS = (Object.entries(PAYMENT_METHOD_LABELS) as [ImmediatePaymentMethod, string][]).map(
  ([value, label]) => ({ value, label }),
)

export function SalesSection() {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const priceSeq = useRef(0)

  const [statusTab, setStatusTab] = useState<'all' | PurchaseInvoiceStatus>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [banner, setBanner] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [selected, setSelected] = useState<SalesInvoice | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)

  const [partyId, setPartyId] = useState('')
  const partyIdRef = useRef(partyId)
  const [invoiceDate, setInvoiceDate] = useState(todayIso())
  const [packagesCount, setPackagesCount] = useState('')
  const [discount, setDiscount] = useState('')
  const [paidAmount, setPaidAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<ImmediatePaymentMethod>('cash')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<SalesLineState[]>([
    { item_id: '', stock_bucket: 'normal', quantity: '', unit_price: '' },
  ])
  const [formError, setFormError] = useState<string | null>(null)

  const listQuery = useQuery({
    queryKey: ['sales-invoices', factoryKey, { status: statusTab, search: search.trim(), page }],
    queryFn: ({ signal }) =>
      fetchSalesInvoices(
        {
          status: statusTab === 'all' ? undefined : statusTab,
          search: search.trim() || undefined,
          page,
          per_page: 25,
        },
        signal,
      ),
    enabled: Boolean(factoryKey),
  })

  const tradersQuery = usePartiesQuery({ type: 'trader', active_only: true, per_page: 100 })
  const finishedQuery = useItemsQuery({ type: 'finished', active_only: true, per_page: 100 })
  const traders = tradersQuery.data?.data ?? []
  const models = finishedQuery.data?.data ?? []

  const subtotal = useMemo(
    () =>
      sumDecimal(
        lines.map((l) =>
          isPositiveQty(l.quantity) && isNonNegativeMoney(l.unit_price)
            ? mulDecimal(l.quantity.trim(), l.unit_price.trim(), 2)
            : '0.00',
        ),
        2,
      ),
    [lines],
  )
  const safeDiscount = discount.trim() && isNonNegativeMoney(discount) ? discount.trim() : '0.00'
  const totalAmount = subDecimal(subtotal, safeDiscount, 2)
  const safePaid = paidAmount.trim() && isNonNegativeMoney(paidAmount) ? paidAmount.trim() : '0.00'
  const remainingAmount = subDecimal(totalAmount, safePaid, 2)

  const invalidateAll = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['sales-invoices', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
    ])

  const createMutation = useMutation({
    mutationFn: () =>
      createSalesInvoiceRequest({
        party_id: Number(partyId),
        invoice_date: invoiceDate,
        packages_count: packagesCount.trim() ? Number(packagesCount.trim()) : null,
        discount: discount.trim() || '0.00',
        paid_amount: paidAmount.trim() || '0.00',
        payment_method: paymentMethod,
        notes: notes.trim() || null,
        items: lines.map((l) => ({
          item_id: Number(l.item_id),
          stock_bucket: l.stock_bucket,
          quantity: l.quantity.trim(),
          unit_price: l.unit_price.trim(),
        })),
      }),
    onSuccess: async (saved) => {
      await invalidateAll()
      setFormOpen(false)
      setBanner(`تم حفظ فاتورة البيع رقم ${saved.invoice_number} وخصم البضاعة من المخزن بنجاح`)
    },
    onError: (err) => setFormError(extractApiErrorMessage(err, 'تعذر حفظ فاتورة البيع')),
  })

  const cancelMutation = useMutation({
    mutationFn: (id: number) => cancelSalesInvoiceRequest(id),
    onSuccess: async (cancelled) => {
      await invalidateAll()
      setSelected(cancelled)
      setConfirmCancel(false)
      setCancelError(null)
      setBanner(`تم إلغاء فاتورة البيع رقم ${cancelled.invoice_number} وإرجاع البضاعة للمخزن`)
    },
    onError: (err) => setCancelError(extractApiErrorMessage(err, 'تعذر إلغاء فاتورة البيع')),
  })

  const applyPriceHint = async (targetPartyId: string, idx: number, itemId: string, seq: number) => {
    if (!targetPartyId || !itemId) return
    try {
      const result = await fetchSupplierLastPrice(Number(targetPartyId), Number(itemId))
      if (seq !== priceSeq.current || partyIdRef.current !== targetPartyId) return
      if (result.unit_price && compareDecimal(result.unit_price, '0', 2) > 0) {
        setLines((prev) =>
          prev.map((line, i) =>
            i === idx && line.item_id === itemId && line.unit_price === ''
              ? { ...line, unit_price: result.unit_price }
              : line,
          ),
        )
      }
    } catch {
      // Allow manual entry seamlessly
    }
  }

  const openNew = (copyFrom?: SalesInvoice) => {
    setFormError(null)
    setPartyId(copyFrom ? String(copyFrom.party_id) : '')
    partyIdRef.current = copyFrom ? String(copyFrom.party_id) : ''
    setInvoiceDate(copyFrom?.invoice_date ?? todayIso())
    setPackagesCount(copyFrom?.packages_count ? String(copyFrom.packages_count) : '')
    setDiscount(copyFrom && compareDecimal(copyFrom.discount, '0', 2) > 0 ? copyFrom.discount : '')
    setPaidAmount(copyFrom && compareDecimal(copyFrom.paid_amount, '0', 2) > 0 ? copyFrom.paid_amount : '')
    setNotes(copyFrom?.notes ?? '')
    setLines(
      copyFrom
        ? copyFrom.items.map((l) => ({
            item_id: String(l.item_id),
            stock_bucket: l.stock_bucket,
            quantity: formatQty(l.quantity).replace(/,/g, ''),
            unit_price: l.unit_price,
          }))
        : [{ item_id: '', stock_bucket: 'normal', quantity: '', unit_price: '' }],
    )
    setSelected(null)
    setFormOpen(true)
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!partyId) return setFormError('يرجى اختيار التاجر أولاً')
    for (const [idx, l] of lines.entries()) {
      if (!l.item_id) return setFormError(`يرجى اختيار الموديل في السطر رقم ${idx + 1}`)
      if (!isPositiveQty(l.quantity)) return setFormError(`الكمية غير صالحة في السطر رقم ${idx + 1}`)
      if (!isNonNegativeMoney(l.unit_price) || l.unit_price.trim() === '') {
        return setFormError(`يرجى إدخال سعر البيع في السطر رقم ${idx + 1}`)
      }
    }
    if (compareDecimal(safeDiscount, subtotal, 2) > 0) return setFormError('الخصم لا يمكن أن يتجاوز الإجمالي')
    if (compareDecimal(totalAmount, '0', 2) <= 0) return setFormError('صافي الفاتورة يجب أن يكون أكبر من صفر')
    if (compareDecimal(safePaid, totalAmount, 2) > 0) return setFormError('المدفوع لا يمكن أن يزيد عن صافي الفاتورة')
    createMutation.mutate()
  }

  const invoices = listQuery.data?.data ?? []
  const summary = listQuery.data?.summary
  const hasPaid = paidAmount.trim() !== '' && compareDecimal(paidAmount, '0', 2) > 0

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
          onClick={() => openNew()}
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
        <ModalDialog
          title="تسجيل فاتورة بيع لتاجر"
          description="يدعم كسور الدستة مثل 7.5، ويجلب آخر سعر اتباع به الموديل لنفس التاجر تلقائياً."
          maxWidthClass="max-w-3xl"
          onClose={() => setFormOpen(false)}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError ? <AlertBanner variant="error" message={formError} /> : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <SelectField
                id="sales_trader"
                label="التاجر"
                value={partyId}
                onChange={(nextId) => {
                  setPartyId(nextId)
                  partyIdRef.current = nextId
                  const seq = ++priceSeq.current
                  lines.forEach((l, idx) => {
                    if (l.item_id && l.unit_price === '') void applyPriceHint(nextId, idx, l.item_id, seq)
                  })
                }}
                options={[
                  { value: '', label: 'اختر التاجر...' },
                  ...traders.map((t) => ({ value: String(t.id), label: t.name })),
                ]}
              />
              <TextInputField id="sales_date" label="تاريخ الفاتورة" type="date" dir="ltr" value={invoiceDate} onChange={setInvoiceDate} />
              <TextInputField id="sales_packages" label="عدد الطرود (اختياري)" inputMode="numeric" dir="auto" value={packagesCount} onChange={setPackagesCount} />
            </div>

            <div className="space-y-2.5">
              {lines.map((line, idx) => {
                const found = models.find((m) => String(m.id) === line.item_id)
                const unitWord = found ? ITEM_SHORT_UNIT_LABELS[found.unit] : 'وحدة'
                return (
                  <div key={idx} className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-5">
                    <div className="col-span-2">
                      <SelectField
                        id={`sales_item_${idx}`}
                        label={`الموديل #${idx + 1}`}
                        compact
                        value={line.item_id}
                        onChange={(nextItemId) => {
                          setLines((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, item_id: nextItemId, unit_price: '' } : l)),
                          )
                          if (partyId && nextItemId) {
                            partyIdRef.current = partyId
                            const seq = ++priceSeq.current
                            void applyPriceHint(partyId, idx, nextItemId, seq)
                          }
                        }}
                        options={[
                          { value: '', label: 'اختر الموديل...' },
                          ...models.map((m) => ({ value: String(m.id), label: `${m.name} (${ITEM_SHORT_UNIT_LABELS[m.unit]})` })),
                        ]}
                      />
                    </div>
                    <SelectField
                      id={`sales_bucket_${idx}`}
                      label="الحالة"
                      compact
                      value={line.stock_bucket}
                      onChange={(val) =>
                        setLines((prev) =>
                          prev.map((l, i) => (i === idx ? { ...l, stock_bucket: val as SalesStockBucket } : l)),
                        )
                      }
                      options={[
                        { value: 'normal', label: STOCK_BUCKET_LABELS.normal },
                        { value: 'damaged', label: STOCK_BUCKET_LABELS.damaged },
                      ]}
                    />
                    <TextInputField
                      id={`sales_qty_${idx}`}
                      label={`الكمية (${unitWord})`}
                      compact
                      inputMode="decimal"
                      dir="auto"
                      value={line.quantity}
                      onChange={(val) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, quantity: val } : l)))}
                    />
                    <div className="flex items-end gap-1">
                      <div className="flex-1">
                        <TextInputField
                          id={`sales_price_${idx}`}
                          label="السعر"
                          compact
                          inputMode="decimal"
                          dir="auto"
                          value={line.unit_price}
                          onChange={(val) =>
                            setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, unit_price: val } : l)))
                          }
                        />
                      </div>
                      {lines.length > 1 ? (
                        <button
                          type="button"
                          aria-label="حذف السطر"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="flex min-h-11 min-w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                )
              })}
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, { item_id: '', stock_bucket: 'normal', quantity: '', unit_price: '' }])}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-700"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة موديل آخر</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
              <TextInputField id="sales_discount" label="خصم (جنيه - اختياري)" inputMode="decimal" dir="auto" value={discount} onChange={setDiscount} />
              <TextInputField id="sales_paid" label="المدفوع الآن (جنيه)" inputMode="decimal" dir="auto" value={paidAmount} onChange={setPaidAmount} />
              {hasPaid ? (
                <SelectField id="sales_pay_method" label="طريقة الدفع" value={paymentMethod} onChange={(v) => setPaymentMethod(v as ImmediatePaymentMethod)} options={PAYMENT_OPTIONS} />
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">إجمالي الأصناف</p>
                <p className="font-bold"><span className="num-ltr">{formatMoney(subtotal)}</span> جنيه</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">صافي الفاتورة</p>
                <p className="font-bold text-[#1E3A5F]"><span className="num-ltr">{formatMoney(totalAmount)}</span> جنيه</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">المتبقي على التاجر</p>
                <p className="font-bold text-amber-800"><span className="num-ltr">{formatMoney(remainingAmount)}</span> جنيه</p>
              </div>
            </div>

            <TextAreaField id="sales_notes" label="ملاحظات (اختياري)" value={notes} onChange={setNotes} />
            <ModalFormActions onCancel={() => setFormOpen(false)} isSaving={createMutation.isPending} saveLabel="حفظ فاتورة البيع" />
          </form>
        </ModalDialog>
      ) : null}

      {selected ? (
        <ModalDialog
          title={`فاتورة بيع رقم ${selected.invoice_number}`}
          description={`التاجر: ${selected.trader_name} — التاريخ: ${formatArabicDate(selected.invoice_date)}`}
          onClose={() => {
            setSelected(null)
            setConfirmCancel(false)
          }}
        >
          <div className="space-y-4">
            {cancelError ? <AlertBanner variant="error" message={cancelError} /> : null}
            <div className="space-y-2 text-xs">
              {selected.items.map((l) => (
                <div key={l.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div>
                    <p className="font-bold text-slate-900">
                      {l.item_name} {l.stock_bucket === 'damaged' ? '(فرز تاني)' : ''}
                    </p>
                    <p className="text-slate-600">
                      الكمية: <span className="num-ltr">{formatQty(l.quantity)}</span>{' '}
                      {l.item_unit ? ITEM_SHORT_UNIT_LABELS[l.item_unit] : ''} ×{' '}
                      <span className="num-ltr">{formatMoney(l.unit_price)}</span>
                    </p>
                  </div>
                  <p className="font-bold text-slate-900"><span className="num-ltr">{formatMoney(l.subtotal)}</span> جنيه</p>
                </div>
              ))}
            </div>

            {(() => {
              const after = getPartyBalanceDisplay('trader', selected.total_with_previous)
              return (
                <div className="space-y-1 rounded-xl border border-slate-200 bg-white p-3.5 text-sm">
                  <div className="flex justify-between"><span>صافي الفاتورة</span><span><span className="num-ltr font-bold">{formatMoney(selected.total_amount)}</span> جنيه</span></div>
                  <div className="flex justify-between text-emerald-800"><span>المدفوع</span><span><span className="num-ltr font-semibold">{formatMoney(selected.paid_amount)}</span> جنيه</span></div>
                  <div className="flex justify-between"><span>المتبقي</span><span><span className="num-ltr font-bold">{formatMoney(selected.remaining_amount)}</span> جنيه</span></div>
                  <div className="flex justify-between border-t border-slate-100 pt-1.5 font-bold text-[#1E3A5F]">
                    <span>حساب التاجر بعد الفاتورة ({after.caption})</span>
                    <span><span className="num-ltr">{after.formattedAbs}</span> جنيه</span>
                  </div>
                </div>
              )
            })()}

            <AttachmentsPanel attachableType="sales_invoice" attachableId={selected.id} />

            {selected.status === 'posted' && confirmCancel ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                <span>سيتم إلغاء الفاتورة وإرجاع البضاعة للمخزن وعكس حساب التاجر.</span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setConfirmCancel(false)} className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-slate-700">تراجع</button>
                  <button type="button" disabled={cancelMutation.isPending} onClick={() => cancelMutation.mutate(selected.id)} className="min-h-9 rounded-lg bg-red-700 px-3 font-semibold text-white">تأكيد الإلغاء</button>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>طباعة A4</span>
                </button>
                <button type="button" onClick={() => openNew(selected)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700">
                  <Copy className="h-3.5 w-3.5" />
                  <span>نسخ كفاتورة جديدة</span>
                </button>
                {selected.status === 'posted' && !confirmCancel ? (
                  <button type="button" onClick={() => setConfirmCancel(true)} className="min-h-10 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50">
                    إلغاء الفاتورة
                  </button>
                ) : null}
              </div>
              <button type="button" onClick={() => setSelected(null)} className="min-h-10 rounded-lg bg-[#1E3A5F] px-4 text-xs font-semibold text-white">
                إغلاق
              </button>
            </div>
          </div>
        </ModalDialog>
      ) : null}
    </div>
  )
}
