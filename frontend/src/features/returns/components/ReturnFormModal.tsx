import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import {
  apiClient,
  createIdempotencyKey,
  extractApiErrorMessage,
  extractApiFieldErrors,
} from '../../../shared/api/client'
import type { ApiEnvelope } from '../../../shared/api/types'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue'
import { compareDecimal, mulDecimal, subDecimal, sumDecimal } from '../../../shared/utils/decimalCalc'
import { focusFirstFieldError } from '../../../shared/utils/focusFirstError'
import { formatMoney, formatQty } from '../../../shared/utils/formatters'
import { isNonNegativeMoney, isPositiveQty, isWholePositiveQty } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { PartySearchSelect } from '../../parties/components/PartySearchSelect'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import type { ReturnType, ReturnableInvoice } from '../types'
import { LegacyReturnLinesSection, type LegacyLineDraft } from './LegacyReturnLinesSection'
import { LinkedReturnLinesSection, type LinkedLineDraft } from './LinkedReturnLinesSection'

function resolveReturnErrorElementId(key: string, isLegacy: boolean): string | null {
  if (key === 'party_id') return 'ret_party'
  if (key === 'return_date') return 'ret_date'
  if (key === 'legacy_reason') return 'ret_legacy_reason'
  if (key === 'original_invoice_id') return 'ret_original_inv'
  if (key === 'refunded_amount') return 'ret_refund'
  const m = /^items\.(\d+)\.(\w+)$/.exec(key)
  if (!m) return null
  const [, idx, field] = m
  if (isLegacy) {
    if (field === 'item_id') return `ret_leg_item_${idx}`
    if (field === 'quantity') return `ret_leg_qty_${idx}`
    if (field === 'unit_price') return `ret_leg_price_${idx}`
    if (field === 'legacy_unit_cost') return `ret_leg_cost_${idx}`
    if (field === 'condition') return `ret_leg_cond_${idx}`
    return null
  }
  if (field === 'sales_invoice_item_id' || field === 'purchase_invoice_item_id' || field === 'item_id') {
    return `ret_src_line_${idx}`
  }
  if (field === 'quantity') return `ret_qty_${idx}`
  if (field === 'condition') return `ret_cond_${idx}`
  return null
}

interface ReturnFormModalProps {
  tab: ReturnType
  onClose: () => void
  onSaved: () => void
}

export function ReturnFormModal({ tab, onClose, onSaved }: ReturnFormModalProps) {
  const queryClient = useQueryClient()
  const { factoryKey, user } = useAuth()
  // Fail-closed: legacy override is ONLY visible when role is explicitly 'owner'
  const isOwner = user?.role === 'owner'
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null)
  const [invoiceSearch, setInvoiceSearch] = useState('')
  const debouncedInvSearch = useDebouncedValue(invoiceSearch.trim(), 250)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const [partyId, setPartyId] = useState('')
  const [partyLabel, setPartyLabel] = useState('')
  const [originalInvoiceId, setOriginalInvoiceId] = useState('')
  const [isLegacy, setIsLegacy] = useState(false)
  const [legacyReason, setLegacyReason] = useState('')
  const [returnDate, setReturnDate] = useState(todayIso())
  const [refunded, setRefunded] = useState('')
  const [notes, setNotes] = useState('')
  const [linkedLines, setLinkedLines] = useState<LinkedLineDraft[]>([
    { source_line_id: '', item_id: '', quantity: '', condition: 'good' },
  ])
  const [legacyLines, setLegacyLines] = useState<LegacyLineDraft[]>([
    { item_id: '', item_label: '', item_unit: null, quantity: '', unit_price: '', legacy_unit_cost: '', condition: 'good' },
  ])
  const [formError, setFormError] = useState<string | null>(null)

  const returnableQuery = useQuery({
    queryKey: ['returnable-invoices', factoryKey, tab, partyId, debouncedInvSearch],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get<
        ApiEnvelope<ReturnableInvoice[]> & { meta?: { has_more?: boolean; total_matching?: number } }
      >('/returns/returnable-invoices', {
        params: { type: tab, party_id: Number(partyId), search: debouncedInvSearch || undefined, per_page: 100 },
        signal,
      })
      return res.data
    },
    enabled: Boolean(factoryKey && partyId && !isLegacy),
  })

  const returnableInvoices = useMemo(() => returnableQuery.data?.data ?? [], [returnableQuery.data])
  const hasMoreInvoices = Boolean(returnableQuery.data?.meta?.has_more)
  const selectedInvoice = useMemo(
    () => returnableInvoices.find((inv) => String(inv.id) === originalInvoiceId) ?? null,
    [returnableInvoices, originalInvoiceId],
  )

  const returnTotalPreview = useMemo(() => {
    if (isLegacy) {
      return sumDecimal(
        legacyLines.map((l) =>
          isPositiveQty(l.quantity) && isNonNegativeMoney(l.unit_price) && l.unit_price.trim() !== ''
            ? mulDecimal(l.quantity.trim(), l.unit_price.trim(), 2)
            : '0.00',
        ),
        2,
      )
    }
    if (!selectedInvoice) return '0.00'
    return sumDecimal(
      linkedLines.map((l) => {
        const src = selectedInvoice.lines.find((sl) => String(sl.line_id) === l.source_line_id)
        if (!src || !isPositiveQty(l.quantity)) return '0.00'
        return mulDecimal(l.quantity.trim(), src.net_unit_price, 2)
      }),
      2,
    )
  }, [isLegacy, legacyLines, linkedLines, selectedInvoice])

  const safeRefundPreview = refunded.trim() && isNonNegativeMoney(refunded) ? refunded.trim() : '0.00'
  const netDeductPreview = subDecimal(returnTotalPreview, safeRefundPreview, 2)

  const hasUnsavedChanges = Boolean(
    partyId ||
      originalInvoiceId ||
      refunded.trim() ||
      notes.trim() ||
      legacyReason.trim() ||
      linkedLines.some((l) => l.quantity.trim() || l.source_line_id) ||
      legacyLines.some((l) => l.item_id || l.quantity.trim()),
  )

  const createMutation = useMutation({
    mutationFn: () => {
      const payload = isLegacy
        ? {
            type: tab,
            party_id: Number(partyId),
            is_legacy: true,
            legacy_reason: legacyReason.trim(),
            return_date: returnDate,
            refunded_amount: refunded.trim() || '0.00',
            notes: notes.trim() || null,
            items: legacyLines.map((l) => ({
              item_id: Number(l.item_id),
              quantity: l.quantity.trim(),
              unit_price: l.unit_price.trim(),
              ...(tab === 'sales_return' ? { legacy_unit_cost: l.legacy_unit_cost.trim() } : {}),
              condition: l.condition,
            })),
          }
        : {
            type: tab,
            party_id: Number(partyId),
            original_invoice_id: Number(originalInvoiceId),
            return_date: returnDate,
            refunded_amount: refunded.trim() || '0.00',
            notes: notes.trim() || null,
            items: linkedLines.map((l) => ({
              item_id: Number(l.item_id),
              ...(tab === 'sales_return'
                ? { sales_invoice_item_id: Number(l.source_line_id) }
                : { purchase_invoice_item_id: Number(l.source_line_id) }),
              quantity: l.quantity.trim(),
              condition: tab === 'purchase_return' ? 'good' : l.condition,
            })),
          }
      const sig = JSON.stringify(payload)
      const idemKey = submitKeyRef.current?.sig === sig ? submitKeyRef.current.key : createIdempotencyKey()
      submitKeyRef.current = { sig, key: idemKey }
      return apiClient.post('/returns', payload, { headers: { 'Idempotency-Key': idemKey } })
    },
    onSuccess: async () => {
      submitKeyRef.current = null
      setFieldErrors({})
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['returns', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['returnable-invoices', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
      ])
      onSaved()
    },
    onError: (err) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) submitKeyRef.current = null
      const extracted = extractApiFieldErrors(err)
      setFieldErrors(extracted)
      if (Object.keys(extracted).length > 0) {
        focusFirstFieldError(extracted, (k) => resolveReturnErrorElementId(k, isLegacy))
      }
      setFormError(extractApiErrorMessage(err, 'تعذر حفظ المرتجع'))
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setFieldErrors({})
    const errs: Record<string, string> = {}

    if (!partyId) errs.party_id = 'يرجى اختيار الطرف أولاً'

    if (isLegacy) {
      if (legacyReason.trim().length < 5) {
        errs.legacy_reason = 'يرجى كتابة سبب واضح للمرتجع التاريخي (5 أحرف على الأقل)'
      }
      legacyLines.forEach((l, idx) => {
        if (!l.item_id) errs[`items.${idx}.item_id`] = `يرجى اختيار الصنف في السطر رقم ${idx + 1}`
        if (!isPositiveQty(l.quantity)) errs[`items.${idx}.quantity`] = `الكمية غير صالحة في السطر رقم ${idx + 1}`
        else if (l.item_unit === 'piece' && !isWholePositiveQty(l.quantity)) {
          errs[`items.${idx}.quantity`] = `الكمية في السطر رقم ${idx + 1} يجب أن تكون عدداً صحيحاً من القطع`
        }
        if (!isNonNegativeMoney(l.unit_price) || l.unit_price.trim() === '') {
          errs[`items.${idx}.unit_price`] = `يرجى إدخال السعر في السطر رقم ${idx + 1}`
        }
        if (tab === 'sales_return' && (!isNonNegativeMoney(l.legacy_unit_cost) || compareDecimal(l.legacy_unit_cost, '0', 2) <= 0)) {
          errs[`items.${idx}.legacy_unit_cost`] = `يرجى إدخال تكلفة الوحدة الموثقة في السطر رقم ${idx + 1}`
        }
      })
    } else if (partyId) {
      if (!selectedInvoice) {
        errs.original_invoice_id = 'يرجى اختيار الفاتورة الأصلية المرتبط بها المرتجع'
      } else {
        const qtyBySourceLine: Record<string, string> = {}
        linkedLines.forEach((l, idx) => {
          const src = selectedInvoice.lines.find((sl) => String(sl.line_id) === l.source_line_id)
          if (!src) {
            errs[`items.${idx}.item_id`] = `يرجى اختيار بند الفاتورة في السطر رقم ${idx + 1}`
            return
          }
          if (!isPositiveQty(l.quantity)) {
            errs[`items.${idx}.quantity`] = `الكمية غير صالحة في السطر رقم ${idx + 1}`
            return
          }
          if (src.item_unit === 'piece' && !isWholePositiveQty(l.quantity)) {
            errs[`items.${idx}.quantity`] = `الكمية في السطر رقم ${idx + 1} يجب أن تكون عدداً صحيحاً من القطع`
            return
          }
          const nextTotal = sumDecimal([qtyBySourceLine[l.source_line_id] ?? '0.000', l.quantity.trim()], 3)
          qtyBySourceLine[l.source_line_id] = nextTotal
          if (compareDecimal(nextTotal, src.returnable_qty, 3) > 0) {
            errs[`items.${idx}.quantity`] =
              `مجموع الكميات المطلوبة لبند (${src.item_name}) هو ${formatQty(nextTotal)} وأكبر من المتبقي القابل للإرجاع (${formatQty(src.returnable_qty)})`
          }
        })
      }
    }

    if (refunded.trim() && !isNonNegativeMoney(refunded)) errs.refunded_amount = 'صيغة المبلغ المردود كاش غير صحيحة'
    else if (compareDecimal(safeRefundPreview, returnTotalPreview, 2) > 0) {
      errs.refunded_amount = 'المبلغ المردود كاش لا يمكن أن يزيد عن إجمالي المرتجع'
    }

    const firstMsg = Object.values(errs)[0]
    if (firstMsg) {
      setFieldErrors(errs)
      setFormError(firstMsg)
      focusFirstFieldError(errs, (k) => resolveReturnErrorElementId(k, isLegacy))
      return
    }
    createMutation.mutate()
  }

  return (
    <ModalDialog
      title={tab === 'sales_return' ? 'فاتورة مرتجع من تاجر' : 'فاتورة مرتجع لمورد'}
      description="مربوط محاسبياً بالفاتورة والدفعة الأصلية لعكس التكلفة والربح بدقة تامة."
      maxWidthClass="max-w-2xl"
      hasUnsavedChanges={hasUnsavedChanges}
      isSaving={createMutation.isPending}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError ? <AlertBanner variant="error" message={formError} /> : null}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <PartySearchSelect
            id="ret_party"
            label={tab === 'sales_return' ? 'التاجر' : 'المورد'}
            partyType={tab === 'sales_return' ? 'trader' : 'supplier'}
            selectedId={partyId}
            initialLabel={partyLabel}
            disabled={createMutation.isPending}
            error={fieldErrors.party_id}
            onSelect={(nextId, party) => {
              setPartyId(nextId)
              setPartyLabel(party ? party.name : '')
              setOriginalInvoiceId('')
              setLinkedLines([{ source_line_id: '', item_id: '', quantity: '', condition: 'good' }])
            }}
          />
          <TextInputField
            id="ret_date"
            label="تاريخ المرتجع"
            type="date"
            dir="ltr"
            value={returnDate}
            onChange={setReturnDate}
            error={fieldErrors.return_date}
          />
        </div>

        {isOwner ? (
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
            <input
              type="checkbox"
              checked={isLegacy}
              onChange={(e) => {
                setIsLegacy(e.target.checked)
                setFormError(null)
                setFieldErrors({})
              }}
              className="h-4 w-4 rounded border-amber-400"
            />
            <span>مرتجع تاريخي بدون فاتورة أصلية على النظام (يتطلب صلاحية المالك وسبب وتكلفة موثقة)</span>
          </label>
        ) : null}

        {isLegacy ? (
          <LegacyReturnLinesSection
            tab={tab}
            legacyReason={legacyReason}
            onLegacyReasonChange={setLegacyReason}
            lines={legacyLines}
            onChangeLines={setLegacyLines}
            fieldErrors={fieldErrors}
            disabled={createMutation.isPending}
          />
        ) : (
          <LinkedReturnLinesSection
            tab={tab}
            partyId={partyId}
            isLoading={returnableQuery.isLoading}
            isError={returnableQuery.isError}
            onRetry={() => void returnableQuery.refetch()}
            invoiceSearch={invoiceSearch}
            debouncedInvSearch={debouncedInvSearch}
            onInvoiceSearchChange={setInvoiceSearch}
            hasMoreInvoices={hasMoreInvoices}
            returnableInvoices={returnableInvoices}
            originalInvoiceId={originalInvoiceId}
            onSelectInvoice={(nextInvId) => {
              setOriginalInvoiceId(nextInvId)
              setLinkedLines([{ source_line_id: '', item_id: '', quantity: '', condition: 'good' }])
            }}
            selectedInvoice={selectedInvoice}
            linkedLines={linkedLines}
            onChangeLines={setLinkedLines}
            fieldErrors={fieldErrors}
            disabled={createMutation.isPending}
          />
        )}

        <TextInputField
          id="ret_refund"
          label={tab === 'sales_return' ? 'المبلغ المردود كاش للتاجر (اختياري)' : 'المبلغ المسترد كاش من المورد (اختياري)'}
          inputMode="decimal"
          dir="auto"
          value={refunded}
          onChange={setRefunded}
          placeholder="0"
          error={fieldErrors.refunded_amount}
        />

        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div>
            <p className="text-slate-500">إجمالي المرتجع</p>
            <p className="num-ltr mt-0.5 text-sm font-bold text-slate-900">{formatMoney(returnTotalPreview)} جنيه</p>
          </div>
          <div>
            <p className="text-slate-500">الصافي المخصوم من الحساب</p>
            <p className="num-ltr mt-0.5 text-sm font-bold text-emerald-800">{formatMoney(netDeductPreview)} جنيه</p>
          </div>
        </div>

        <TextAreaField id="ret_notes" label="ملاحظات (اختياري)" value={notes} onChange={setNotes} />
        <ModalFormActions onCancel={onClose} isSaving={createMutation.isPending} saveLabel="حفظ المرتجع" />
      </form>
    </ModalDialog>
  )
}
