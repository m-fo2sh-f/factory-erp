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
import { compareDecimal, divDecimal, mulDecimal, subDecimal, sumDecimal } from '../../../shared/utils/decimalCalc'
import { calcExactDozenPiecesSubtotal, formatQtyForUnit } from '../../../shared/utils/dozenDisplay'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import {
  isNonNegativeMoney,
  isPositiveQty,
  isWholePositiveQty,
  normalizeDigitsToAscii,
} from '../../../shared/utils/validation'
import { AttachmentsPanel } from '../../attachments/components/AttachmentsPanel'
import { useAuth } from '../../auth/hooks/useAuth'
import { useItemsQuery } from '../../catalog/hooks/useItemsQuery'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import { PartySearchSelect } from '../../parties/components/PartySearchSelect'
import { getPartyBalanceDisplay } from '../../parties/utils/balanceDisplay'
import { InvoiceChequeFields } from '../../payments/components/InvoiceChequeFields'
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
import { formatDozenPiecesLabel } from '../utils/dozenPieces'
import { DozenPiecesInput } from './DozenPiecesInput'

interface SalesLineState {
  item_id: string
  stock_bucket: SalesStockBucket
  quantity: string
  total_pieces?: number
  price_mode: 'piece' | 'dozen'
  unit_price: string
}

const PAYMENT_OPTIONS = (Object.entries(PAYMENT_METHOD_LABELS) as [ImmediatePaymentMethod, string][]).map(
  ([value, label]) => ({ value, label }),
)

export function SalesSection() {
  const queryClient = useQueryClient()
  const { factoryKey, settings } = useAuth()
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
  const [partyLabel, setPartyLabel] = useState('')
  const partyIdRef = useRef(partyId)
  const [invoiceDate, setInvoiceDate] = useState(todayIso())
  const [packagesCount, setPackagesCount] = useState('')
  const [discount, setDiscount] = useState('')
  const [paidAmount, setPaidAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<ImmediatePaymentMethod>('cash')
  const [hasCheque, setHasCheque] = useState(false)
  const [chequeAmount, setChequeAmount] = useState('')
  const [chequeNumber, setChequeNumber] = useState('')
  const [chequeDueDate, setChequeDueDate] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<SalesLineState[]>([
    { item_id: '', stock_bucket: 'normal', quantity: '', price_mode: 'piece', unit_price: '' },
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

  const finishedQuery = useItemsQuery({ type: 'finished', active_only: true, per_page: 100 })
  const models = useMemo(() => finishedQuery.data?.data ?? [], [finishedQuery.data])

  const subtotal = useMemo(
    () =>
      sumDecimal(
        lines.map((l) => {
          if (!isNonNegativeMoney(l.unit_price)) return '0.00'
          const foundModel = models.find((m) => String(m.id) === l.item_id)
          if (foundModel?.unit === 'piece' && l.price_mode === 'dozen') {
            const pcs = l.total_pieces && l.total_pieces > 0
              ? l.total_pieces
              : isPositiveQty(l.quantity)
                ? Number(l.quantity.trim())
                : 0
            return Number.isInteger(pcs) && pcs > 0
              ? calcExactDozenPiecesSubtotal(pcs, l.unit_price.trim(), 12)
              : '0.00'
          }
          if (l.total_pieces && l.total_pieces > 0 && foundModel?.unit === 'dozen') {
            return calcExactDozenPiecesSubtotal(
              l.total_pieces,
              l.unit_price.trim(),
              foundModel.pieces_per_unit || 12,
            )
          }
          return isPositiveQty(l.quantity) ? mulDecimal(l.quantity.trim(), l.unit_price.trim(), 2) : '0.00'
        }),
        2,
      ),
    [lines, models],
  )
  const safeDiscount = discount.trim() && isNonNegativeMoney(discount) ? discount.trim() : '0.00'
  const totalAmount = subDecimal(subtotal, safeDiscount, 2)
  const safePaid = paidAmount.trim() && isNonNegativeMoney(paidAmount) ? paidAmount.trim() : '0.00'
  const remainingAmount = subDecimal(totalAmount, safePaid, 2)
  const safeCheque =
    hasCheque && chequeAmount.trim() && isNonNegativeMoney(chequeAmount) ? chequeAmount.trim() : '0.00'
  const remainingAfterCheque = subDecimal(remainingAmount, safeCheque, 2)

  const invalidateAll = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['sales-invoices', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['payments', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
    ])

  const createMutation = useMutation({
    mutationFn: () => {
      const cleanPackages = normalizeDigitsToAscii(packagesCount).trim()
      return createSalesInvoiceRequest({
        party_id: Number(partyId),
        invoice_date: invoiceDate,
        packages_count: cleanPackages ? Number(cleanPackages) : null,
        discount: discount.trim() || '0.00',
        paid_amount: paidAmount.trim() || '0.00',
        payment_method: paymentMethod,
        ...(hasCheque && chequeAmount.trim()
          ? {
              cheque_amount: chequeAmount.trim(),
              cheque_number: chequeNumber.trim() || null,
              cheque_due_date: chequeDueDate || null,
            }
          : {}),
        notes: notes.trim() || null,
        items: lines.map((l) => ({
          item_id: Number(l.item_id),
          stock_bucket: l.stock_bucket,
          quantity: l.quantity.trim(),
          ...(l.total_pieces && l.total_pieces > 0 ? { total_pieces: l.total_pieces } : {}),
          price_mode: l.price_mode,
          unit_price: l.unit_price.trim(),
        })),
      })
    },
    onSuccess: async (saved) => {
      await invalidateAll()
      setFormOpen(false)
      setSelected(saved)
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

  const applyPriceHint = async (
    targetPartyId: string,
    idx: number,
    itemId: string,
    seq: number,
    replaceablePrice: string,
  ) => {
    if (!targetPartyId || !itemId) return
    try {
      const result = await fetchSupplierLastPrice(Number(targetPartyId), Number(itemId))
      if (seq !== priceSeq.current || partyIdRef.current !== targetPartyId) return
      if (result.unit_price && compareDecimal(result.unit_price, '0', 2) > 0) {
        setLines((prev) =>
          prev.map((line, i) =>
            i === idx &&
            line.item_id === itemId &&
            (line.unit_price === '' || line.unit_price === replaceablePrice)
              ? { ...line, unit_price: result.unit_price }
              : line,
          ),
        )
      }
    } catch {
      // Keep default inventory price / manual entry seamlessly
    }
  }

  const openNew = (copyFrom?: SalesInvoice) => {
    setFormError(null)
    setPartyId(copyFrom ? String(copyFrom.party_id) : '')
    setPartyLabel(copyFrom ? copyFrom.trader_name : '')
    partyIdRef.current = copyFrom ? String(copyFrom.party_id) : ''
    setInvoiceDate(todayIso())
    setPackagesCount(copyFrom?.packages_count ? String(copyFrom.packages_count) : '')
    setDiscount(copyFrom && compareDecimal(copyFrom.discount, '0', 2) > 0 ? copyFrom.discount : '')
    setPaidAmount('')
    setHasCheque(false)
    setChequeAmount('')
    setChequeNumber('')
    setChequeDueDate('')
    setNotes(copyFrom?.notes ?? '')
    setLines(
      copyFrom
        ? copyFrom.items.map((l) => {
            const cleanQty = formatQty(l.quantity).replace(/,/g, '')
            const wholePcs = l.item_unit === 'piece' && isWholePositiveQty(cleanQty) ? Math.round(Number(cleanQty)) : undefined
            return {
              item_id: String(l.item_id),
              stock_bucket: l.stock_bucket,
              quantity: cleanQty,
              ...(wholePcs ? { total_pieces: wholePcs } : {}),
              price_mode: l.item_unit === 'dozen' ? 'dozen' : 'piece',
              unit_price: l.unit_price,
            }
          })
        : [{ item_id: '', stock_bucket: 'normal', quantity: '', price_mode: 'piece', unit_price: '' }],
    )
    setSelected(null)
    setFormOpen(true)
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!partyId) return setFormError('يرجى اختيار التاجر أولاً')
    const cleanPackages = normalizeDigitsToAscii(packagesCount).trim()
    if (cleanPackages !== '' && !/^[1-9]\d{0,3}$/.test(cleanPackages)) {
      return setFormError('عدد الطرود يجب أن يكون رقماً صحيحاً أكبر من صفر')
    }
    if (discount.trim() && !isNonNegativeMoney(discount)) {
      return setFormError('قيمة الخصم غير صحيحة')
    }
    if (paidAmount.trim() && !isNonNegativeMoney(paidAmount)) {
      return setFormError('قيمة المبلغ المدفوع غير صحيحة')
    }
    for (const [idx, l] of lines.entries()) {
      if (!l.item_id) return setFormError(`يرجى اختيار الموديل في السطر رقم ${idx + 1}`)
      if (!isPositiveQty(l.quantity)) return setFormError(`الكمية غير صالحة في السطر رقم ${idx + 1}`)
      const foundModel = models.find((m) => String(m.id) === l.item_id)
      if (foundModel?.unit === 'piece' && !isWholePositiveQty(l.quantity)) {
        return setFormError(`الكمية في السطر رقم ${idx + 1} يجب أن تكون عدداً صحيحاً من القطع`)
      }
      if (!isNonNegativeMoney(l.unit_price) || l.unit_price.trim() === '') {
        return setFormError(`يرجى إدخال سعر البيع في السطر رقم ${idx + 1}`)
      }
    }
    if (compareDecimal(safeDiscount, subtotal, 2) > 0) return setFormError('الخصم لا يمكن أن يتجاوز الإجمالي')
    if (compareDecimal(totalAmount, '0', 2) <= 0) return setFormError('صافي الفاتورة يجب أن يكون أكبر من صفر')
    if (compareDecimal(safePaid, totalAmount, 2) > 0) return setFormError('المدفوع لا يمكن أن يزيد عن صافي الفاتورة')
    if (hasCheque && chequeAmount.trim()) {
      if (!isNonNegativeMoney(chequeAmount) || compareDecimal(chequeAmount, '0', 2) <= 0) {
        return setFormError('يرجى إدخال قيمة شيك آجل صحيحة أكبر من صفر')
      }
      if (!chequeDueDate) {
        return setFormError('يرجى تحديد تاريخ استحقاق الشيك الآجل')
      }
      if (compareDecimal(safeCheque, remainingAmount, 2) > 0) {
        return setFormError('مجموع المدفوع الفوري والشيك الآجل لا يمكن أن يزيد عن صافي الفاتورة')
      }
    }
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
              <PartySearchSelect
                id="sales_trader"
                label="التاجر"
                partyType="trader"
                selectedId={partyId}
                initialLabel={partyLabel}
                onSelect={(nextId, party) => {
                  setPartyId(nextId)
                  setPartyLabel(party?.name ?? '')
                  partyIdRef.current = nextId
                  if (!nextId) return
                  const seq = ++priceSeq.current
                  lines.forEach((l, idx) => {
                    if (!l.item_id) return
                    const found = models.find((m) => String(m.id) === l.item_id)
                    const fallback = found?.default_sale_price ?? ''
                    if (l.unit_price === '' || l.unit_price === fallback) {
                      void applyPriceHint(nextId, idx, l.item_id, seq, fallback)
                    }
                  })
                }}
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
                          const foundModel = models.find((m) => String(m.id) === nextItemId)
                          const nextMode: 'piece' | 'dozen' = foundModel?.unit === 'dozen' ? 'dozen' : 'piece'
                          const defaultPrice =
                            foundModel?.default_sale_price &&
                            compareDecimal(foundModel.default_sale_price, '0', 2) > 0
                              ? foundModel.default_sale_price
                              : ''
                          setLines((prev) =>
                            prev.map((l, i) =>
                              i === idx
                                ? {
                                    ...l,
                                    item_id: nextItemId,
                                    price_mode: nextMode,
                                    total_pieces: undefined,
                                    unit_price: defaultPrice,
                                  }
                                : l,
                            ),
                          )
                          if (partyId && nextItemId) {
                            partyIdRef.current = partyId
                            const seq = ++priceSeq.current
                            void applyPriceHint(partyId, idx, nextItemId, seq, defaultPrice)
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
                      onChange={(val) =>
                        setLines((prev) =>
                          prev.map((l, i) => (i === idx ? { ...l, quantity: val, total_pieces: undefined } : l)),
                        )
                      }
                    />
                    <div className="flex items-end gap-1">
                      <div className="flex-1">
                        <TextInputField
                          id={`sales_price_${idx}`}
                          label={line.price_mode === 'dozen' ? 'سعر الدستة' : 'سعر القطعة'}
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
                    {found?.unit === 'piece' ? (
                      <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-5">
                        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-[11px] font-semibold">
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) =>
                                prev.map((l, i) => {
                                  if (i !== idx || l.price_mode === 'piece') return l
                                  const nextPrice =
                                    l.unit_price.trim() !== '' && isNonNegativeMoney(l.unit_price)
                                      ? divDecimal(l.unit_price.trim(), '12', 2)
                                      : found.default_sale_price &&
                                          compareDecimal(found.default_sale_price, '0', 2) > 0
                                        ? found.default_sale_price
                                        : ''
                                  return { ...l, price_mode: 'piece', unit_price: nextPrice }
                                }),
                              )
                            }
                            className={`rounded-md px-2.5 py-1 transition-colors ${
                              line.price_mode === 'piece'
                                ? 'bg-[#1E3A5F] text-white'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            بيع وتسعير بالقطعة
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) =>
                                prev.map((l, i) => {
                                  if (i !== idx || l.price_mode === 'dozen') return l
                                  const nextPrice =
                                    l.unit_price.trim() !== '' && isNonNegativeMoney(l.unit_price)
                                      ? mulDecimal(l.unit_price.trim(), '12', 2)
                                      : found.default_sale_price &&
                                          compareDecimal(found.default_sale_price, '0', 2) > 0
                                        ? mulDecimal(found.default_sale_price, '12', 2)
                                        : ''
                                  return { ...l, price_mode: 'dozen', unit_price: nextPrice }
                                }),
                              )
                            }
                            className={`rounded-md px-2.5 py-1 transition-colors ${
                              line.price_mode === 'dozen'
                                ? 'bg-[#1E3A5F] text-white'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            بيع وتسعير بالدستة
                          </button>
                        </div>
                        <DozenPiecesInput
                          lineIndex={idx}
                          quantity={line.quantity}
                          targetUnit="piece"
                          piecesPerUnit={12}
                          onChangeQuantity={(nextQty, totalPieces) =>
                            setLines((prev) =>
                              prev.map((l, i) =>
                                i === idx ? { ...l, quantity: nextQty, total_pieces: totalPieces } : l,
                              ),
                            )
                          }
                        />
                      </div>
                    ) : found?.unit === 'dozen' ? (
                      <DozenPiecesInput
                        lineIndex={idx}
                        quantity={line.quantity}
                        targetUnit="dozen"
                        piecesPerUnit={found.pieces_per_unit || 12}
                        onChangeQuantity={(nextQty, totalPieces) =>
                          setLines((prev) =>
                            prev.map((l, i) =>
                              i === idx ? { ...l, quantity: nextQty, total_pieces: totalPieces } : l,
                            ),
                          )
                        }
                      />
                    ) : null}
                  </div>
                )
              })}
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { item_id: '', stock_bucket: 'normal', quantity: '', price_mode: 'piece', unit_price: '' },
                  ])
                }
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

            <InvoiceChequeFields
              idPrefix="sales"
              partyRole="trader"
              enabled={hasCheque}
              onToggle={(next) => {
                setHasCheque(next)
                if (!next) {
                  setChequeAmount('')
                  setChequeNumber('')
                  setChequeDueDate('')
                }
              }}
              amount={chequeAmount}
              onAmountChange={setChequeAmount}
              chequeNumber={chequeNumber}
              onChequeNumberChange={setChequeNumber}
              dueDate={chequeDueDate}
              onDueDateChange={setChequeDueDate}
              maxRemaining={remainingAmount}
            />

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
                <p className="text-xs text-slate-500">
                  {hasCheque && compareDecimal(safeCheque, '0', 2) > 0
                    ? 'المتبقي على التاجر (شامل الشيك المعلق)'
                    : 'المتبقي على التاجر'}
                </p>
                <p className="font-bold text-amber-800"><span className="num-ltr">{formatMoney(remainingAmount)}</span> جنيه</p>
                {hasCheque && compareDecimal(safeCheque, '0', 2) > 0 ? (
                  <p className="text-[10.5px] text-slate-600">
                    منه شيك آجل <span className="num-ltr font-semibold">{formatMoney(safeCheque)}</span> + باقي{' '}
                    <span className="num-ltr font-semibold">{formatMoney(remainingAfterCheque)}</span> ج
                  </p>
                ) : null}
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
            <div className="print-only mb-3 flex items-start justify-between border-b-2 border-slate-900 pb-2 text-black" dir="rtl">
              <div>
                <h1 className="text-base font-bold">{settings?.factory_name || 'مصنع الطنطاوي'}</h1>
                {settings?.subtitle ? <p className="text-[10px] text-slate-700">{settings.subtitle}</p> : null}
                {settings?.phones || settings?.address ? (
                  <p className="mt-0.5 text-[9px] text-slate-600">
                    {[settings?.address, settings?.phones].filter(Boolean).join(' • ')}
                  </p>
                ) : null}
              </div>
              <div className="text-left">
                <p className="text-sm font-bold">فاتورة بيع رقم {selected.invoice_number}</p>
                <p className="text-[10px]">التاجر: {selected.trader_name}</p>
                <p className="num-ltr text-[10px]">التاريخ: {formatArabicDate(selected.invoice_date)}</p>
                {selected.packages_count ? (
                  <p className="text-[10px]">عدد الطرود: <span className="num-ltr font-bold">{selected.packages_count}</span></p>
                ) : null}
              </div>
            </div>
            {cancelError ? <AlertBanner variant="error" message={cancelError} /> : null}
            <div className="space-y-2 text-xs">
              {selected.items.map((l) => (
                <div key={l.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div>
                    <p className="font-bold text-slate-900">
                      {l.item_name} {l.stock_bucket === 'damaged' ? '(فرز تاني)' : ''}
                    </p>
                    <p className="text-slate-600">
                      الكمية:{' '}
                      {l.item_unit
                        ? formatQtyForUnit(l.quantity, l.item_unit, ITEM_SHORT_UNIT_LABELS[l.item_unit], 12, true)
                        : formatQty(l.quantity)}
                      {l.item_unit === 'dozen' && formatDozenPiecesLabel(l.quantity) ? (
                        <span className="text-[11px] text-slate-500">
                          {' '}
                          ({formatDozenPiecesLabel(l.quantity)})
                        </span>
                      ) : null}{' '}
                      × <span className="num-ltr">{formatMoney(l.unit_price)}</span>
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
                  {compareDecimal(selected.discount, '0', 2) > 0 ? (
                    <>
                      <div className="flex justify-between text-xs text-slate-600"><span>الإجمالي قبل الخصم</span><span><span className="num-ltr font-semibold">{formatMoney(selected.subtotal)}</span> جنيه</span></div>
                      <div className="flex justify-between text-xs text-amber-800"><span>الخصم</span><span>− <span className="num-ltr font-semibold">{formatMoney(selected.discount)}</span> جنيه</span></div>
                    </>
                  ) : null}
                  <div className="flex justify-between"><span>صافي الفاتورة</span><span><span className="num-ltr font-bold">{formatMoney(selected.total_amount)}</span> جنيه</span></div>
                  <div className="flex justify-between text-emerald-800"><span>المدفوع</span><span><span className="num-ltr font-semibold">{formatMoney(selected.paid_amount)}</span> جنيه</span></div>
                  <div className="flex justify-between"><span>المتبقي</span><span><span className="num-ltr font-bold">{formatMoney(selected.remaining_amount)}</span> جنيه</span></div>
                  <div className="flex justify-between border-t border-slate-100 pt-1.5 text-xs text-slate-600">
                    <span>الرصيد السابق</span>
                    <span><span className="num-ltr">{formatMoney(selected.previous_balance_snapshot)}</span> جنيه</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 pt-1.5 font-bold text-[#1E3A5F]">
                    <span>حساب التاجر بعد الفاتورة ({after.formalCaption})</span>
                    <span><span className="num-ltr">{after.formattedAbs}</span> جنيه</span>
                  </div>
                </div>
              )
            })()}

            {selected.notes ? (
              <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">ملاحظات: {selected.notes}</p>
            ) : null}

            <AttachmentsPanel attachableType="sales_invoice" attachableId={selected.id} />

            {selected.status === 'posted' && confirmCancel ? (
              <div className="print-hidden flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                <span>سيتم إلغاء الفاتورة وإرجاع البضاعة للمخزن وعكس حساب التاجر.</span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setConfirmCancel(false)} className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-slate-700">تراجع</button>
                  <button type="button" disabled={cancelMutation.isPending} onClick={() => cancelMutation.mutate(selected.id)} className="min-h-9 rounded-lg bg-red-700 px-3 font-semibold text-white">تأكيد الإلغاء</button>
                </div>
              </div>
            ) : null}

            <div className="print-hidden flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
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
