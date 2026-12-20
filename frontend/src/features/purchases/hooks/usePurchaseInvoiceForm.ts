import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { extractApiErrorMessage } from '../../../shared/api/client'
import type { FormStatusMessage } from '../../../shared/types/forms'
import { compareDecimal, subDecimal, sumDecimal } from '../../../shared/utils/decimalCalc'
import { isNonNegativeMoney } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { useItemsQuery } from '../../catalog/hooks/useItemsQuery'
import { usePartiesQuery } from '../../parties/hooks/usePartiesQuery'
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

  const suppliersQuery = usePartiesQuery({ type: 'supplier', active_only: true, per_page: 100 })
  const fabricsQuery = useItemsQuery({ type: 'fabric', active_only: true, per_page: 100 })
  const suppliesQuery = useItemsQuery({ type: 'supply', active_only: true, per_page: 100 })

  const suppliers = suppliersQuery.data?.data ?? []
  const purchasableItems = useMemo(
    () => [...(fabricsQuery.data?.data ?? []), ...(suppliesQuery.data?.data ?? [])],
    [fabricsQuery.data, suppliesQuery.data],
  )

  const [partyId, setPartyId] = useState(copyFrom ? String(copyFrom.party_id) : '')
  const [supplierInvoiceRef, setSupplierInvoiceRef] = useState(copyFrom?.supplier_invoice_ref ?? '')
  const [invoiceDate, setInvoiceDate] = useState(copyFrom?.invoice_date ?? todayIso())
  const [discount, setDiscount] = useState(
    copyFrom && compareDecimal(copyFrom.discount, '0', 2) > 0 ? copyFrom.discount : '',
  )
  const [paidAmount, setPaidAmount] = useState(
    copyFrom && compareDecimal(copyFrom.paid_amount, '0', 2) > 0 ? copyFrom.paid_amount : '',
  )
  const [paymentMethod, setPaymentMethod] = useState<ImmediatePaymentMethod>('cash')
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

  const partyIdRef = useRef(partyId)

  const applyPriceHint = async (targetPartyId: string, lineIndex: number, itemId: string, seq: number) => {
    if (!targetPartyId || !itemId) return
    try {
      const result = await fetchSupplierLastPrice(Number(targetPartyId), Number(itemId))
      if (seq !== lastPriceSeq.current || partyIdRef.current !== targetPartyId) return
      if (result.unit_price && compareDecimal(result.unit_price, '0', 2) > 0) {
        setLines((prev) =>
          prev.map((line, idx) =>
            idx === lineIndex && line.item_id === itemId && line.unit_price === ''
              ? { ...line, unit_price: result.unit_price }
              : line,
          ),
        )
      }
    } catch {
      // Manual entry remains available if price hint lookup fails
    }
  }

  const handleSelectSupplier = (nextPartyId: string) => {
    setPartyId(nextPartyId)
    partyIdRef.current = nextPartyId
    const seq = ++lastPriceSeq.current
    lines.forEach((line, idx) => {
      if (line.item_id && line.unit_price === '') {
        void applyPriceHint(nextPartyId, idx, line.item_id, seq)
      }
    })
  }

  const handleSelectItem = (index: number, nextItemId: string) => {
    const item = purchasableItems.find((entry) => String(entry.id) === nextItemId)
    const supportsWeightDeduction = item ? item.type === 'fabric' || item.unit === 'kg' : false

    setLines((prev) =>
      prev.map((line, idx) =>
        idx === index
          ? {
              ...line,
              item_id: nextItemId,
              unit_price: '',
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
      void applyPriceHint(partyId, index, nextItemId, seq)
    }
  }

  const mutation = useMutation({
    mutationFn: () =>
      createPurchaseInvoiceRequest({
        party_id: Number(partyId),
        supplier_invoice_ref: supplierInvoiceRef.trim() || null,
        invoice_date: invoiceDate,
        discount: discount.trim() || '0.00',
        paid_amount: paidAmount.trim() || '0.00',
        payment_method: paymentMethod,
        notes: notes.trim() || null,
        items: lines.map((line) => ({
          item_id: Number(line.item_id),
          rolls_count: line.rolls_count.trim() ? Number(line.rolls_count.trim()) : null,
          gross_quantity: line.gross_quantity.trim(),
          tare_weight: line.tare_weight.trim() || '0.000',
          unit_price: line.unit_price.trim(),
          subtotal: line.custom_subtotal.trim() || null,
        })),
      }),
    onSuccess: async (saved) => {
      await invalidatePurchaseCaches(queryClient, factoryKey)
      onSaved(saved)
    },
    onError: (error) => {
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
    mutation.mutate()
  }

  return {
    suppliers,
    purchasableItems,
    isLoadingOptions: suppliersQuery.isLoading || fabricsQuery.isLoading || suppliesQuery.isLoading,
    isOptionsError: suppliersQuery.isError || fabricsQuery.isError || suppliesQuery.isError,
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
