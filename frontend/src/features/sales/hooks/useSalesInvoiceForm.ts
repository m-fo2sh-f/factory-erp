import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import {
  createIdempotencyKey,
  extractApiErrorMessage,
  extractApiFieldErrors,
} from '../../../shared/api/client'
import { compareDecimal, subDecimal, sumDecimal, mulDecimal } from '../../../shared/utils/decimalCalc'
import { calcExactDozenPiecesSubtotal } from '../../../shared/utils/dozenDisplay'
import { focusFirstFieldError } from '../../../shared/utils/focusFirstError'
import { formatQty } from '../../../shared/utils/formatters'
import {
  isNonNegativeMoney,
  isPositiveQty,
  isWholePositiveQty,
  normalizeDigitsToAscii,
} from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { ITEM_SHORT_UNIT_LABELS, type CatalogItem, type ItemUnit } from '../../catalog/types'
import { fetchSupplierLastPrice } from '../../purchases/api/purchasesApi'
import type { ImmediatePaymentMethod } from '../../purchases/types'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import { createSalesInvoiceRequest } from '../api/salesApi'
import type { SalesInvoice, SalesStockBucket } from '../types'

export interface SalesLineState {
  item_id: string
  item_label?: string
  item_unit?: ItemUnit
  pieces_per_unit?: number
  default_sale_price?: string
  stock_bucket: SalesStockBucket
  quantity: string
  dozen_draft: string
  total_pieces?: number
  price_mode: 'piece' | 'dozen'
  unit_price: string
}

/**
 * Converts a fractional dozen string like "7.5" into an exact integer piece count (90)
 * using integer arithmetic (never float rounding errors like 7.5 -> 8!).
 */
export function parseExactDozenToPieces(raw: string): number | null {
  const clean = normalizeDigitsToAscii(raw).trim()
  if (!/^\d+(?:\.\d{1,3})?$/.test(clean)) return null
  const [intPart = '0', decPart = ''] = clean.split('.')
  const scaled = BigInt(intPart) * 1000n + BigInt(decPart.padEnd(3, '0'))
  if (scaled <= 0n) return null
  const piecesScaled = scaled * 12n
  if (piecesScaled % 1000n !== 0n) return null
  return Number(piecesScaled / 1000n)
}

function resolveSalesErrorElementId(key: string): string | null {
  if (key === 'party_id') return 'sales_trader'
  if (key === 'invoice_date') return 'sales_date'
  if (key === 'packages_count') return 'sales_packages'
  if (key === 'discount') return 'sales_discount'
  if (key === 'paid_amount') return 'sales_paid'
  if (key === 'cheque_amount') return 'sales_cheque_amount'
  if (key === 'cheque_due_date') return 'sales_cheque_due'
  const m = /^items\.(\d+)\.(\w+)$/.exec(key)
  if (!m) return null
  const [, idx, field] = m
  if (field === 'item_id') return `sales_item_${idx}`
  if (field === 'quantity' || field === 'total_pieces') return `sales_qty_${idx}`
  if (field === 'unit_price') return `sales_price_${idx}`
  if (field === 'stock_bucket') return `sales_bucket_${idx}`
  return null
}

function emptySalesLine(): SalesLineState {
  return {
    item_id: '',
    item_label: '',
    stock_bucket: 'normal',
    quantity: '',
    dozen_draft: '',
    price_mode: 'piece',
    unit_price: '',
  }
}

export function useSalesInvoiceForm(
  copyFrom: SalesInvoice | null,
  onSaved: (invoice: SalesInvoice) => void,
) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const priceSeq = useRef(0)
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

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
            item_label: l.item_name
              ? `${l.item_name}${l.item_unit ? ` (${ITEM_SHORT_UNIT_LABELS[l.item_unit]})` : ''}`
              : '',
            item_unit: l.item_unit ?? undefined,
            pieces_per_unit: l.item_unit === 'dozen' ? 12 : 1,
            stock_bucket: l.stock_bucket,
            quantity: cleanQty,
            dozen_draft: '',
            ...(wholePcs ? { total_pieces: wholePcs } : {}),
            price_mode: l.item_unit === 'dozen' ? 'dozen' : 'piece',
            unit_price: l.unit_price,
          }
        })
      : [emptySalesLine()],
  )

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const subtotal = useMemo(
    () =>
      sumDecimal(
        lines.map((l) => {
          if (!isNonNegativeMoney(l.unit_price)) return '0.00'
          if (l.item_unit === 'piece' && l.price_mode === 'dozen') {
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
          if (l.total_pieces && l.total_pieces > 0 && l.item_unit === 'dozen') {
            return calcExactDozenPiecesSubtotal(l.total_pieces, l.unit_price.trim(), l.pieces_per_unit || 12)
          }
          return isPositiveQty(l.quantity) ? mulDecimal(l.quantity.trim(), l.unit_price.trim(), 2) : '0.00'
        }),
        2,
      ),
    [lines],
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
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) submitKeyRef.current = null
      const extracted = extractApiFieldErrors(err)
      setFieldErrors(extracted)
      if (Object.keys(extracted).length > 0) {
        focusFirstFieldError(extracted, resolveSalesErrorElementId)
      }
      setFormError(extractApiErrorMessage(err, 'تعذر حفظ فاتورة البيع'))
    },
  })

  const selectTrader = (nextId: string, name: string) => {
    setPartyId(nextId)
    setPartyLabel(name)
    clearFieldError('party_id')
    partyIdRef.current = nextId
    if (!nextId) return
    const seq = ++priceSeq.current
    lines.forEach((l, idx) => {
      if (!l.item_id) return
      const fallback = l.default_sale_price ?? ''
      if (l.unit_price === '' || l.unit_price === fallback) {
        void applyPriceHint(nextId, idx, l.item_id, seq, fallback)
      }
    })
  }

  const selectLineItem = (idx: number, nextItemId: string, item: CatalogItem | null) => {
    clearFieldError(`items.${idx}.item_id`)
    const nextMode: 'piece' | 'dozen' = item?.unit === 'dozen' ? 'dozen' : 'piece'
    const defaultPrice =
      item?.default_sale_price && compareDecimal(item.default_sale_price, '0', 2) > 0
        ? item.default_sale_price
        : ''
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? {
              ...l,
              item_id: nextItemId,
              item_label: item ? `${item.name} (${ITEM_SHORT_UNIT_LABELS[item.unit]})` : '',
              item_unit: item?.unit,
              pieces_per_unit: item?.pieces_per_unit ?? 1,
              default_sale_price: defaultPrice,
              price_mode: nextMode,
              total_pieces: undefined,
              dozen_draft: '',
              unit_price: item ? defaultPrice : '',
            }
          : l,
      ),
    )
    if (partyId && nextItemId) {
      partyIdRef.current = partyId
      const seq = ++priceSeq.current
      void applyPriceHint(partyId, idx, nextItemId, seq, defaultPrice)
    }
  }

  const updateLine = (idx: number, updater: (prev: SalesLineState) => SalesLineState) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? updater(l) : l)))
    clearFieldError(`items.${idx}.quantity`)
    clearFieldError(`items.${idx}.unit_price`)
    clearFieldError(`items.${idx}.stock_bucket`)
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setFieldErrors({})
    const errs: Record<string, string> = {}

    if (!partyId) errs.party_id = 'يرجى اختيار التاجر أولاً'
    const cleanPackages = normalizeDigitsToAscii(packagesCount).trim()
    if (cleanPackages !== '' && !/^[1-9]\d{0,3}$/.test(cleanPackages)) {
      errs.packages_count = 'عدد الطرود يجب أن يكون رقماً صحيحاً أكبر من صفر'
    }
    if (discount.trim() && !isNonNegativeMoney(discount)) errs.discount = 'قيمة الخصم غير صحيحة'
    else if (compareDecimal(safeDiscount, subtotal, 2) > 0) errs.discount = 'الخصم لا يمكن أن يتجاوز الإجمالي'
    if (paidAmount.trim() && !isNonNegativeMoney(paidAmount)) errs.paid_amount = 'قيمة المبلغ المدفوع غير صحيحة'
    else if (compareDecimal(safePaid, totalAmount, 2) > 0) errs.paid_amount = 'المدفوع لا يمكن أن يزيد عن صافي الفاتورة'

    lines.forEach((l, idx) => {
      if (!l.item_id) errs[`items.${idx}.item_id`] = `يرجى اختيار الموديل في السطر رقم ${idx + 1}`
      if (l.item_unit === 'piece' && l.price_mode === 'dozen' && l.dozen_draft.trim() !== '') {
        if (parseExactDozenToPieces(l.dozen_draft) === null) {
          errs[`items.${idx}.quantity`] = `عدد الدست (${l.dozen_draft}) في السطر رقم ${idx + 1} لا يعادل عدداً صحيحاً من القطع`
        }
      }
      if (!errs[`items.${idx}.quantity`] && !isPositiveQty(l.quantity)) {
        errs[`items.${idx}.quantity`] = `الكمية غير صالحة في السطر رقم ${idx + 1}`
      } else if (!errs[`items.${idx}.quantity`] && l.item_unit === 'piece' && !isWholePositiveQty(l.quantity)) {
        errs[`items.${idx}.quantity`] = `الكمية في السطر رقم ${idx + 1} يجب أن تكون عدداً صحيحاً من القطع`
      }
      if (!isNonNegativeMoney(l.unit_price) || l.unit_price.trim() === '') {
        errs[`items.${idx}.unit_price`] = `يرجى إدخال سعر البيع في السطر رقم ${idx + 1}`
      }
    })

    if (hasCheque) {
      if (!chequeAmount.trim() || !isNonNegativeMoney(chequeAmount) || compareDecimal(chequeAmount, '0', 2) <= 0) {
        errs.cheque_amount = 'يرجى إدخال قيمة شيك آجل صحيحة أكبر من صفر أو إلغاء تفعيل خيار الشيك الآجل'
      } else if (compareDecimal(safeCheque, remainingAmount, 2) > 0) {
        errs.cheque_amount = 'مجموع المدفوع الفوري والشيك الآجل لا يمكن أن يزيد عن صافي الفاتورة'
      }
      if (!chequeDueDate) errs.cheque_due_date = 'يرجى تحديد تاريخ استحقاق الشيك الآجل'
    }

    const firstMsg = Object.values(errs)[0]
    if (firstMsg) {
      setFieldErrors(errs)
      setFormError(firstMsg)
      focusFirstFieldError(errs, resolveSalesErrorElementId)
      return
    }
    if (compareDecimal(totalAmount, '0', 2) <= 0) {
      setFormError('صافي الفاتورة يجب أن يكون أكبر من صفر')
      return
    }
    createMutation.mutate()
  }

  return {
    partyId,
    partyLabel,
    selectTrader,
    invoiceDate,
    setInvoiceDate: (v: string) => {
      setInvoiceDate(v)
      clearFieldError('invoice_date')
    },
    packagesCount,
    setPackagesCount: (v: string) => {
      setPackagesCount(v)
      clearFieldError('packages_count')
    },
    discount,
    setDiscount: (v: string) => {
      setDiscount(v)
      clearFieldError('discount')
    },
    paidAmount,
    setPaidAmount: (v: string) => {
      setPaidAmount(v)
      clearFieldError('paid_amount')
    },
    paymentMethod,
    setPaymentMethod,
    hasCheque,
    setHasCheque,
    chequeAmount,
    setChequeAmount: (v: string) => {
      setChequeAmount(v)
      clearFieldError('cheque_amount')
    },
    chequeNumber,
    setChequeNumber,
    chequeDueDate,
    setChequeDueDate: (v: string) => {
      setChequeDueDate(v)
      clearFieldError('cheque_due_date')
    },
    notes,
    setNotes,
    lines,
    addLine: () => setLines((prev) => [...prev, emptySalesLine()]),
    removeLine: (idx: number) => setLines((prev) => prev.filter((_, i) => i !== idx)),
    selectLineItem,
    updateLine,
    subtotal,
    totalAmount,
    remainingAmount,
    safeCheque,
    remainingAfterCheque,
    hasPaid,
    hasUnsavedChanges,
    fieldErrors,
    formError,
    isSaving: createMutation.isPending,
    handleSubmit,
  }
}
