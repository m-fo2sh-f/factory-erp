import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import {
  createIdempotencyKey,
  extractApiErrorMessage,
  extractApiFieldErrors,
} from '../../../shared/api/client'
import type { FormStatusMessage } from '../../../shared/types/forms'
import { compareDecimal, subDecimal, sumDecimal } from '../../../shared/utils/decimalCalc'
import { focusFirstFieldError } from '../../../shared/utils/focusFirstError'
import { isNonNegativeMoney, isNonNegativeQty, isPositiveQty } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { ITEM_SHORT_UNIT_LABELS, type CatalogItem } from '../../catalog/types'
import { createPurchaseInvoiceRequest, fetchSupplierLastPrice } from '../api/purchasesApi'
import type { ImmediatePaymentMethod, PurchaseInvoice } from '../types'
import { invalidatePurchaseCaches } from '../utils/purchaseCache'
import {
  computeLinePreview,
  createEmptyPurchaseLine,
  linesFromCopiedInvoice,
  todayIso,
  type PurchaseFormLine,
} from '../utils/purchaseCalculations'

function resolvePurchaseErrorElementId(key: string): string | null {
  if (key === 'party_id') return 'purchase_supplier'
  if (key === 'invoice_date') return 'purchase_date'
  if (key === 'supplier_invoice_ref') return 'purchase_supplier_ref'
  if (key === 'discount') return 'purchase_discount'
  if (key === 'paid_amount') return 'purchase_paid'
  if (key === 'cheque_amount') return 'purchase_cheque_amount'
  if (key === 'cheque_due_date') return 'purchase_cheque_due'
  const lineMatch = /^items\.(\d+)\.(\w+)$/.exec(key)
  if (!lineMatch) return null
  const [, idx, field] = lineMatch
  if (field === 'item_id') return `purchase_item_${idx}`
  if (field === 'gross_quantity' || field === 'quantity') return `purchase_gross_${idx}`
  if (field === 'tare_weight') return `purchase_tare_${idx}`
  if (field === 'unit_price') return `purchase_price_${idx}`
  if (field === 'subtotal') return `purchase_custom_sub_${idx}`
  if (field === 'rolls_count') return `purchase_rolls_${idx}`
  return null
}

export function usePurchaseInvoiceForm(
  copyFrom: PurchaseInvoice | null,
  onSaved: (invoice: PurchaseInvoice) => void,
) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const lastPriceSeq = useRef(0)
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null)

  const [partyId, setPartyId] = useState(copyFrom ? String(copyFrom.party_id) : '')
  const [supplierInvoiceRef, setSupplierInvoiceRef] = useState('')
  const [invoiceDate, setInvoiceDate] = useState(todayIso())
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
  const [lines, setLines] = useState<PurchaseFormLine[]>(() => linesFromCopiedInvoice(copyFrom))
  const [status, setStatus] = useState<FormStatusMessage>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const subtotal = useMemo(
    () => sumDecimal(lines.map((line) => computeLinePreview(line).effectiveSubtotal), 2),
    [lines],
  )
  const safeDiscount = discount.trim() !== '' && isNonNegativeMoney(discount) ? discount.trim() : '0.00'
  const totalAmount = subDecimal(subtotal, safeDiscount, 2)
  const safePaid = paidAmount.trim() !== '' && isNonNegativeMoney(paidAmount) ? paidAmount.trim() : '0.00'
  const remainingAmount = subDecimal(totalAmount, safePaid, 2)
  const safeCheque =
    hasCheque && chequeAmount.trim() !== '' && isNonNegativeMoney(chequeAmount) ? chequeAmount.trim() : '0.00'
  const remainingAfterCheque = subDecimal(remainingAmount, safeCheque, 2)

  const partyIdRef = useRef(partyId)

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const applyPriceHint = async (
    targetPartyId: string,
    lineIndex: number,
    itemId: string,
    seq: number,
    replaceablePrice: string,
  ) => {
    if (!targetPartyId || !itemId) return
    try {
      const result = await fetchSupplierLastPrice(Number(targetPartyId), Number(itemId))
      if (seq !== lastPriceSeq.current || partyIdRef.current !== targetPartyId) return
      if (result.unit_price && compareDecimal(result.unit_price, '0', 2) > 0) {
        setLines((prev) =>
          prev.map((line, idx) =>
            idx === lineIndex &&
            line.item_id === itemId &&
            (line.unit_price === '' || line.unit_price === replaceablePrice)
              ? { ...line, unit_price: result.unit_price }
              : line,
          ),
        )
      }
    } catch {
      // Keep default inventory price / manual entry available
    }
  }

  const handleSelectSupplier = (nextPartyId: string) => {
    setPartyId(nextPartyId)
    clearFieldError('party_id')
    partyIdRef.current = nextPartyId
    if (!nextPartyId) return
    const seq = ++lastPriceSeq.current
    lines.forEach((line, idx) => {
      if (!line.item_id) return
      const fallback = line.default_cost_price ?? ''
      if (line.unit_price === '' || line.unit_price === fallback) {
        void applyPriceHint(nextPartyId, idx, line.item_id, seq, fallback)
      }
    })
  }

  const handleSelectItem = (index: number, nextItemId: string, item: CatalogItem | null) => {
    clearFieldError(`items.${index}.item_id`)
    const supportsWeightDeduction = item ? item.type === 'fabric' || item.unit === 'kg' : false
    const defaultCost =
      item?.default_cost_price && compareDecimal(item.default_cost_price, '0', 2) > 0
        ? item.default_cost_price
        : ''

    setLines((prev) =>
      prev.map((line, idx) =>
        idx === index
          ? {
              ...line,
              item_id: nextItemId,
              item_label: item ? `${item.name} (${ITEM_SHORT_UNIT_LABELS[item.unit]})` : '',
              item_type: item?.type,
              item_unit: item?.unit,
              default_cost_price: defaultCost,
              unit_price: item ? defaultCost : '',
              custom_subtotal: '',
              rolls_count: item?.type === 'fabric' ? line.rolls_count : '',
              tare_weight: supportsWeightDeduction ? line.tare_weight : '',
            }
          : line,
      ),
    )

    if (partyId && nextItemId) {
      partyIdRef.current = partyId
      const seq = ++lastPriceSeq.current
      void applyPriceHint(partyId, index, nextItemId, seq, defaultCost)
    }
  }

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        party_id: Number(partyId),
        supplier_invoice_ref: supplierInvoiceRef.trim() || null,
        invoice_date: invoiceDate,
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
        items: lines.map((line) => ({
          item_id: Number(line.item_id),
          rolls_count: line.rolls_count.trim() ? Number(line.rolls_count.trim()) : null,
          gross_quantity: line.gross_quantity.trim(),
          tare_weight: line.tare_weight.trim() || '0.000',
          unit_price: line.unit_price.trim(),
          subtotal: line.custom_subtotal.trim() || null,
        })),
      }
      const sig = JSON.stringify(payload)
      const idemKey = submitKeyRef.current?.sig === sig ? submitKeyRef.current.key : createIdempotencyKey()
      submitKeyRef.current = { sig, key: idemKey }
      return createPurchaseInvoiceRequest(payload, idemKey)
    },
    onSuccess: async (saved) => {
      submitKeyRef.current = null
      setFieldErrors({})
      await invalidatePurchaseCaches(queryClient, factoryKey)
      onSaved(saved)
    },
    onError: (error) => {
      const httpStatus = (error as { response?: { status?: number } })?.response?.status
      if (httpStatus && httpStatus >= 400 && httpStatus < 500) submitKeyRef.current = null
      const extracted = extractApiFieldErrors(error)
      setFieldErrors(extracted)
      if (Object.keys(extracted).length > 0) {
        focusFirstFieldError(extracted, resolvePurchaseErrorElementId)
      }
      setStatus({ type: 'error', text: extractApiErrorMessage(error, 'تعذر حفظ فاتورة الشراء') })
    },
  })

  const updateLine = (index: number, patch: Partial<PurchaseFormLine>) => {
    setLines((prev) => prev.map((line, idx) => (idx === index ? { ...line, ...patch } : line)))
    Object.keys(patch).forEach((k) => {
      clearFieldError(`items.${index}.${k === 'custom_subtotal' ? 'subtotal' : k}`)
    })
  }

  const failValidation = (errors: Record<string, string>, message: string) => {
    setFieldErrors(errors)
    setStatus({ type: 'error', text: message })
    focusFirstFieldError(errors, resolvePurchaseErrorElementId)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setStatus(null)
    setFieldErrors({})
    const errs: Record<string, string> = {}

    if (!partyId) errs.party_id = 'يرجى اختيار المورد أولاً'
    if (!invoiceDate) errs.invoice_date = 'يرجى تحديد تاريخ الفاتورة'

    lines.forEach((line, idx) => {
      const rowNum = idx + 1
      if (!line.item_id) errs[`items.${idx}.item_id`] = `يرجى اختيار الصنف في السطر رقم ${rowNum}`
      if (!isPositiveQty(line.gross_quantity)) {
        errs[`items.${idx}.gross_quantity`] = `الكمية غير صالحة في السطر رقم ${rowNum}`
      }
      if (line.tare_weight.trim() !== '') {
        if (!isNonNegativeQty(line.tare_weight)) {
          errs[`items.${idx}.tare_weight`] = `وزن الغلاف غير صالح في السطر رقم ${rowNum}`
        } else if (isPositiveQty(line.gross_quantity) && compareDecimal(line.tare_weight, line.gross_quantity, 3) >= 0) {
          errs[`items.${idx}.tare_weight`] = `خصم الغلاف يجب أن يكون أقل من الوزن القائم في السطر رقم ${rowNum}`
        }
      }
      if (line.unit_price.trim() === '' || !isNonNegativeMoney(line.unit_price)) {
        errs[`items.${idx}.unit_price`] = `يرجى إدخال السعر الصحيح في السطر رقم ${rowNum}`
      }
      if (line.custom_subtotal.trim() !== '' && !isNonNegativeMoney(line.custom_subtotal)) {
        errs[`items.${idx}.subtotal`] = `الإجمالي اليدوي غير صالح في السطر رقم ${rowNum}`
      }
    })

    if (discount.trim() !== '' && !isNonNegativeMoney(discount)) errs.discount = 'قيمة الخصم غير صحيحة'
    else if (compareDecimal(safeDiscount, subtotal, 2) > 0) errs.discount = 'الخصم لا يمكن أن يتجاوز إجمالي الأصناف'

    if (paidAmount.trim() !== '' && !isNonNegativeMoney(paidAmount)) errs.paid_amount = 'قيمة المدفوع غير صحيحة'
    else if (compareDecimal(safePaid, totalAmount, 2) > 0) errs.paid_amount = 'المدفوع لا يمكن أن يزيد عن صافي الفاتورة'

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
      failValidation(errs, firstMsg)
      return
    }
    if (compareDecimal(totalAmount, '0', 2) <= 0) {
      setStatus({ type: 'error', text: 'صافي الفاتورة يجب أن يكون أكبر من صفر' })
      return
    }
    mutation.mutate()
  }

  return {
    partyId,
    handleSelectSupplier,
    supplierInvoiceRef,
    setSupplierInvoiceRef,
    invoiceDate,
    setInvoiceDate: (v: string) => {
      setInvoiceDate(v)
      clearFieldError('invoice_date')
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
    safeCheque,
    remainingAfterCheque,
    notes,
    setNotes,
    lines,
    subtotal,
    totalAmount,
    remainingAmount,
    status,
    fieldErrors,
    isSaving: mutation.isPending,
    updateLine,
    handleSelectItem,
    addLine: () => setLines((prev) => [...prev, createEmptyPurchaseLine()]),
    removeLine: (index: number) =>
      setLines((prev) => (prev.length === 1 ? prev : prev.filter((_, idx) => idx !== index))),
    handleSubmit,
  }
}
