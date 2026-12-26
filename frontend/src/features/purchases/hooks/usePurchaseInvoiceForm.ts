import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { createIdempotencyKey, extractApiErrorMessage } from '../../../shared/api/client'
import type { FormStatusMessage } from '../../../shared/types/forms'
import { compareDecimal, subDecimal, sumDecimal } from '../../../shared/utils/decimalCalc'
import { isNonNegativeMoney } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { useItemsQuery } from '../../catalog/hooks/useItemsQuery'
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
import { validatePurchaseInvoiceForm } from '../utils/purchaseValidation'

export function usePurchaseInvoiceForm(
  copyFrom: PurchaseInvoice | null,
  onSaved: (invoice: PurchaseInvoice) => void,
) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const lastPriceSeq = useRef(0)
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null)

  const fabricsQuery = useItemsQuery({ type: 'fabric', active_only: true, per_page: 100 })
  const suppliesQuery = useItemsQuery({ type: 'supply', active_only: true, per_page: 100 })

  const purchasableItems = useMemo(
    () => [...(fabricsQuery.data?.data ?? []), ...(suppliesQuery.data?.data ?? [])],
    [fabricsQuery.data, suppliesQuery.data],
  )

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
    partyIdRef.current = nextPartyId
    if (!nextPartyId) return
    const seq = ++lastPriceSeq.current
    lines.forEach((line, idx) => {
      if (!line.item_id) return
      const found = purchasableItems.find((entry) => String(entry.id) === line.item_id)
      const fallback = found?.default_cost_price ?? ''
      if (line.unit_price === '' || line.unit_price === fallback) {
        void applyPriceHint(nextPartyId, idx, line.item_id, seq, fallback)
      }
    })
  }

  const handleSelectItem = (index: number, nextItemId: string) => {
    const item = purchasableItems.find((entry) => String(entry.id) === nextItemId)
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
              unit_price: defaultCost,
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
      await invalidatePurchaseCaches(queryClient, factoryKey)
      onSaved(saved)
    },
    onError: (error) => {
      // Preserve Idempotency-Key on ambiguous network drop/timeout; clear ONLY on explicit 4xx rejection
      const status = (error as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) submitKeyRef.current = null
      setStatus({ type: 'error', text: extractApiErrorMessage(error, 'تعذر حفظ فاتورة الشراء') })
    },
  })

  const updateLine = (index: number, patch: Partial<PurchaseFormLine>) => {
    setLines((prev) => prev.map((line, idx) => (idx === index ? { ...line, ...patch } : line)))
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setStatus(null)
    const error = validatePurchaseInvoiceForm({
      partyId,
      invoiceDate,
      lines,
      discount,
      safeDiscount,
      subtotal,
      totalAmount,
      paidAmount,
      safePaid,
    })
    if (error) {
      setStatus({ type: 'error', text: error })
      return
    }
    if (hasCheque && chequeAmount.trim()) {
      if (!isNonNegativeMoney(chequeAmount) || compareDecimal(chequeAmount, '0', 2) <= 0) {
        setStatus({ type: 'error', text: 'يرجى إدخال قيمة شيك آجل صحيحة أكبر من صفر' })
        return
      }
      if (!chequeDueDate) {
        setStatus({ type: 'error', text: 'يرجى تحديد تاريخ استحقاق الشيك الآجل' })
        return
      }
      if (compareDecimal(safeCheque, remainingAmount, 2) > 0) {
        setStatus({ type: 'error', text: 'مجموع المدفوع الفوري والشيك الآجل لا يمكن أن يزيد عن صافي الفاتورة' })
        return
      }
    }
    mutation.mutate()
  }

  return {
    purchasableItems,
    isLoadingOptions: fabricsQuery.isLoading || suppliesQuery.isLoading,
    isOptionsError: fabricsQuery.isError || suppliesQuery.isError,
    partyId,
    handleSelectSupplier,
    supplierInvoiceRef,
    setSupplierInvoiceRef,
    invoiceDate,
    setInvoiceDate,
    discount,
    setDiscount,
    paidAmount,
    setPaidAmount,
    paymentMethod,
    setPaymentMethod,
    hasCheque,
    setHasCheque,
    chequeAmount,
    setChequeAmount,
    chequeNumber,
    setChequeNumber,
    chequeDueDate,
    setChequeDueDate,
    safeCheque,
    remainingAfterCheque,
    notes,
    setNotes,
    lines,
    subtotal,
    totalAmount,
    remainingAmount,
    status,
    isSaving: mutation.isPending,
    updateLine,
    handleSelectItem,
    addLine: () => setLines((prev) => [...prev, createEmptyPurchaseLine()]),
    removeLine: (index: number) =>
      setLines((prev) => (prev.length === 1 ? prev : prev.filter((_, idx) => idx !== index))),
    handleSubmit,
  }
}
