import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { createIdempotencyKey, extractApiErrorMessage, extractApiFieldErrors } from '../../../shared/api/client'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { SelectField } from '../../../shared/components/SelectField'
import { compareDecimal, divDecimal, mulDecimal, subDecimal, sumDecimal } from '../../../shared/utils/decimalCalc'
import { calcExactDozenPiecesSubtotal } from '../../../shared/utils/dozenDisplay'
import { formatMoney, formatQty } from '../../../shared/utils/formatters'
import {
  isNonNegativeMoney,
  isPositiveQty,
  isWholePositiveQty,
  normalizeDigitsToAscii,
} from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { useItemsQuery } from '../../catalog/hooks/useItemsQuery'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import { PartySearchSelect } from '../../parties/components/PartySearchSelect'
import { InvoiceChequeFields } from '../../payments/components/InvoiceChequeFields'
import { fetchSupplierLastPrice } from '../../purchases/api/purchasesApi'
import { PAYMENT_METHOD_LABELS, type ImmediatePaymentMethod } from '../../purchases/types'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import { createSalesInvoiceRequest } from '../api/salesApi'
import { STOCK_BUCKET_LABELS, type SalesInvoice, type SalesStockBucket } from '../types'
import { DozenPiecesInput } from './DozenPiecesInput'

interface SalesLineState {
  item_id: string
  stock_bucket: SalesStockBucket
  quantity: string
  dozen_draft: string
  total_pieces?: number
  price_mode: 'piece' | 'dozen'
  unit_price: string
}

const PAYMENT_OPTIONS = (Object.entries(PAYMENT_METHOD_LABELS) as [ImmediatePaymentMethod, string][]).map(
  ([value, label]) => ({ value, label }),
)

/**
 * Converts a fractional dozen string like "7.5" into an exact integer piece count (90)
 * using integer arithmetic (never float rounding errors like 7.5 -> 8!).
 */
function parseExactDozenToPieces(raw: string): number | null {
  const clean = normalizeDigitsToAscii(raw).trim()
  if (!/^\d+(?:\.\d{1,3})?$/.test(clean)) return null
  const [intPart = '0', decPart = ''] = clean.split('.')
  const scaled = BigInt(intPart) * 1000n + BigInt(decPart.padEnd(3, '0'))
  if (scaled <= 0n) return null
  const piecesScaled = scaled * 12n
  if (piecesScaled % 1000n !== 0n) return null
  return Number(piecesScaled / 1000n)
}

interface SalesInvoiceFormModalProps {
  copyFrom: SalesInvoice | null
  onClose: () => void
  onSaved: (invoice: SalesInvoice) => void
}

export function SalesInvoiceFormModal({ copyFrom, onClose, onSaved }: SalesInvoiceFormModalProps) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const priceSeq = useRef(0)
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const [partyId, setPartyId] = useState(copyFrom ? String(copyFrom.party_id) : '')
  const [partyLabel, setPartyLabel] = useState(copyFrom ? copyFrom.trader_name : '')
  const partyIdRef = useRef(partyId)
  const [invoiceDate, setInvoiceDate] = useState(todayIso())
  const [packagesCount, setPackagesCount] = useState(copyFrom?.packages_count ? String(copyFrom.packages_count) : '')
  const [discount, setDiscount] = useState(
    copyFrom && compareDecimal(copyFrom.discount, '0', 2) > 0 ? copyFrom.discount : '',
  )
  const [paidAmount, setPaidAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<ImmediatePaymentMethod>('cash')
  const [hasCheque, setHasCheque] = useState(false)
  const [chequeAmount, setChequeAmount] = useState('')
  const [chequeNumber, setChequeNumber] = useState('')
  const [chequeDueDate, setChequeDueDate] = useState('')
  const [notes, setNotes] = useState(copyFrom?.notes ?? '')
  const [lines, setLines] = useState<SalesLineState[]>(() =>
    copyFrom
      ? copyFrom.items.map((l) => {
          const cleanQty = formatQty(l.quantity).replace(/,/g, '')
          const wholePcs =
            l.item_unit === 'piece' && isWholePositiveQty(cleanQty) ? Math.round(Number(cleanQty)) : undefined
          return {
            item_id: String(l.item_id),
            stock_bucket: l.stock_bucket,
            quantity: cleanQty,
            dozen_draft: '',
            ...(wholePcs ? { total_pieces: wholePcs } : {}),
            price_mode: l.item_unit === 'dozen' ? 'dozen' : 'piece',
            unit_price: l.unit_price,
          }
        })
      : [{ item_id: '', stock_bucket: 'normal', quantity: '', dozen_draft: '', price_mode: 'piece', unit_price: '' }],
  )
  const [formError, setFormError] = useState<string | null>(null)

  const finishedQuery = useItemsQuery({ type: 'finished', active_only: true, per_page: 100 })
  const models = useMemo(() => finishedQuery.data?.data ?? [], [finishedQuery.data])

  const subtotal = useMemo(
    () =>
      sumDecimal(
        lines.map((l) => {
          if (!isNonNegativeMoney(l.unit_price)) return '0.00'
          const foundModel = models.find((m) => String(m.id) === l.item_id)
          if (foundModel?.unit === 'piece' && l.price_mode === 'dozen') {
            const pcs =
              l.total_pieces && l.total_pieces > 0
                ? l.total_pieces
                : isPositiveQty(l.quantity)
                  ? Number(l.quantity.trim())
                  : 0
            return Number.isInteger(pcs) && pcs > 0
              ? calcExactDozenPiecesSubtotal(pcs, l.unit_price.trim(), 12)
              : '0.00'
          }
          if (l.total_pieces && l.total_pieces > 0 && foundModel?.unit === 'dozen') {
            return calcExactDozenPiecesSubtotal(l.total_pieces, l.unit_price.trim(), foundModel.pieces_per_unit || 12)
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
  const hasPaid = paidAmount.trim() !== '' && compareDecimal(paidAmount, '0', 2) > 0

  const hasUnsavedChanges = Boolean(
    partyId ||
      packagesCount.trim() ||
      discount.trim() ||
      paidAmount.trim() ||
      notes.trim() ||
      lines.some((l) => l.item_id || l.quantity.trim() || l.dozen_draft.trim()),
  )

  const createMutation = useMutation({
    mutationFn: () => {
      const cleanPackages = normalizeDigitsToAscii(packagesCount).trim()
      const payload = {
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
      }
      const sig = JSON.stringify(payload)
      const idemKey = submitKeyRef.current?.sig === sig ? submitKeyRef.current.key : createIdempotencyKey()
      submitKeyRef.current = { sig, key: idemKey }
      return createSalesInvoiceRequest(payload, idemKey)
    },
    onSuccess: async (saved) => {
      submitKeyRef.current = null
      setFieldErrors({})
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-invoices', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['payments', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
      ])
      onSaved(saved)
    },
    onError: (err) => {
      // Preserve Idempotency-Key across ambiguous network drops/timeouts so retry never duplicates the invoice!
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) submitKeyRef.current = null
      setFieldErrors(extractApiFieldErrors(err))
      setFormError(extractApiErrorMessage(err, 'تعذر حفظ فاتورة البيع'))
    },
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
            i === idx && line.item_id === itemId && (line.unit_price === '' || line.unit_price === replaceablePrice)
              ? { ...line, unit_price: result.unit_price }
              : line,
          ),
        )
      }
    } catch {
      // Keep default inventory price / manual entry
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!partyId) return setFormError('يرجى اختيار التاجر أولاً')
    const cleanPackages = normalizeDigitsToAscii(packagesCount).trim()
    if (cleanPackages !== '' && !/^[1-9]\d{0,3}$/.test(cleanPackages)) {
      return setFormError('عدد الطرود يجب أن يكون رقماً صحيحاً أكبر من صفر')
    }
    if (discount.trim() && !isNonNegativeMoney(discount)) return setFormError('قيمة الخصم غير صحيحة')
    if (paidAmount.trim() && !isNonNegativeMoney(paidAmount)) return setFormError('قيمة المبلغ المدفوع غير صحيحة')
    for (const [idx, l] of lines.entries()) {
      if (!l.item_id) return setFormError(`يرجى اختيار الموديل في السطر رقم ${idx + 1}`)
      const foundModel = models.find((m) => String(m.id) === l.item_id)
      if (foundModel?.unit === 'piece' && l.price_mode === 'dozen' && l.dozen_draft.trim() !== '') {
        const exactPcs = parseExactDozenToPieces(l.dozen_draft)
        if (exactPcs === null) {
          return setFormError(`عدد الدست (${l.dozen_draft}) في السطر رقم ${idx + 1} لا يعادل عدداً صحيحاً من القطع`)
        }
      }
      if (!isPositiveQty(l.quantity)) return setFormError(`الكمية غير صالحة في السطر رقم ${idx + 1}`)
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
      if (!chequeDueDate) return setFormError('يرجى تحديد تاريخ استحقاق الشيك الآجل')
      if (compareDecimal(safeCheque, remainingAmount, 2) > 0) {
        return setFormError('مجموع المدفوع الفوري والشيك الآجل لا يمكن أن يزيد عن صافي الفاتورة')
      }
    }
    createMutation.mutate()
  }

  return (
    <ModalDialog
      title="تسجيل فاتورة بيع لتاجر"
      description="اختر وضع الإدخال صراحةً (بالقطعة أو بالدستة) — في وضع الدستة يمكنك كتابة 7.5 = 90 قطعة مباشرة."
      maxWidthClass="max-w-3xl"
      hasUnsavedChanges={hasUnsavedChanges}
      isSaving={createMutation.isPending}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError ? <AlertBanner variant="error" message={formError} /> : null}
        {Object.keys(fieldErrors).length > 1 ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {Object.values(fieldErrors).map((m, i) => (
              <p key={i}>• {m}</p>
            ))}
          </div>
        ) : null}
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
            const isPieceInDozenMode = found?.unit === 'piece' && line.price_mode === 'dozen'
            const parsedDozenPieces = isPieceInDozenMode && line.dozen_draft.trim() ? parseExactDozenToPieces(line.dozen_draft) : null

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
                        foundModel?.default_sale_price && compareDecimal(foundModel.default_sale_price, '0', 2) > 0
                          ? foundModel.default_sale_price
                          : ''
                      setLines((prev) =>
                        prev.map((l, i) =>
                          i === idx
                            ? { ...l, item_id: nextItemId, price_mode: nextMode, total_pieces: undefined, dozen_draft: '', unit_price: defaultPrice }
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
                    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, stock_bucket: val as SalesStockBucket } : l)))
                  }
                  options={[
                    { value: 'normal', label: STOCK_BUCKET_LABELS.normal },
                    { value: 'damaged', label: STOCK_BUCKET_LABELS.damaged },
                  ]}
                />
                {isPieceInDozenMode ? (
                  <TextInputField
                    id={`sales_qty_${idx}`}
                    label="الكمية (دستة — مثال 7.5)"
                    compact
                    inputMode="decimal"
                    dir="auto"
                    value={line.dozen_draft}
                    placeholder="مثال: 7.5"
                    onChange={(val) => {
                      const exactPcs = parseExactDozenToPieces(val)
                      setLines((prev) =>
                        prev.map((l, i) =>
                          i === idx
                            ? {
                                ...l,
                                dozen_draft: val,
                                quantity: exactPcs !== null ? String(exactPcs) : '',
                                total_pieces: exactPcs ?? undefined,
                              }
                            : l,
                        ),
                      )
                    }}
                  />
                ) : (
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
                )}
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

                {isPieceInDozenMode && line.dozen_draft.trim() !== '' ? (
                  <p className={`col-span-2 text-xs font-semibold sm:col-span-5 ${parsedDozenPieces !== null ? 'text-[#1E3A5F]' : 'text-red-700'}`}>
                    {parsedDozenPieces !== null
                      ? `${line.dozen_draft} دستة = ${parsedDozenPieces} قطعة فعلية`
                      : 'قيمة الدستة لا تعادل عدداً صحيحاً من القطع (استخدم مثل 7.5 أو حاسبة الدستة والقطعة)'}
                  </p>
                ) : null}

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
                                  : found.default_sale_price && compareDecimal(found.default_sale_price, '0', 2) > 0
                                    ? found.default_sale_price
                                    : ''
                              return { ...l, price_mode: 'piece', dozen_draft: '', unit_price: nextPrice }
                            }),
                          )
                        }
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          line.price_mode === 'piece' ? 'bg-[#1E3A5F] text-white' : 'text-slate-600 hover:bg-slate-100'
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
                                  : found.default_sale_price && compareDecimal(found.default_sale_price, '0', 2) > 0
                                    ? mulDecimal(found.default_sale_price, '12', 2)
                                    : ''
                              const dozenHint =
                                l.quantity && isWholePositiveQty(l.quantity)
                                  ? divDecimal(l.quantity, '12', 3).replace(/\.?0+$/, '')
                                  : ''
                              return { ...l, price_mode: 'dozen', dozen_draft: dozenHint, unit_price: nextPrice }
                            }),
                          )
                        }
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          line.price_mode === 'dozen' ? 'bg-[#1E3A5F] text-white' : 'text-slate-600 hover:bg-slate-100'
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
                          prev.map((l, i) => {
                            if (i !== idx) return l
                            const draft =
                              l.price_mode === 'dozen' && totalPieces && totalPieces > 0
                                ? divDecimal(String(totalPieces), '12', 3).replace(/\.?0+$/, '')
                                : l.dozen_draft
                            return { ...l, quantity: nextQty, total_pieces: totalPieces, dozen_draft: draft }
                          }),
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
                        prev.map((l, i) => (i === idx ? { ...l, quantity: nextQty, total_pieces: totalPieces } : l)),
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
                { item_id: '', stock_bucket: 'normal', quantity: '', dozen_draft: '', price_mode: 'piece', unit_price: '' },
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
            <SelectField
              id="sales_pay_method"
              label="طريقة الدفع"
              value={paymentMethod}
              onChange={(v) => setPaymentMethod(v as ImmediatePaymentMethod)}
              options={PAYMENT_OPTIONS}
            />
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
        <ModalFormActions onCancel={onClose} isSaving={createMutation.isPending} saveLabel="حفظ فاتورة البيع" />
      </form>
    </ModalDialog>
  )
}
