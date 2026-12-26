import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { apiClient, createIdempotencyKey, extractApiErrorMessage, extractApiFieldErrors } from '../../../shared/api/client'
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue'
import type { ApiEnvelope } from '../../../shared/api/types'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { SelectField } from '../../../shared/components/SelectField'
import { compareDecimal, mulDecimal, subDecimal, sumDecimal } from '../../../shared/utils/decimalCalc'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { isNonNegativeMoney, isPositiveQty, isWholePositiveQty } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { ItemSearchSelect } from '../../catalog/components/ItemSearchSelect'
import { ITEM_SHORT_UNIT_LABELS, type ItemUnit } from '../../catalog/types'
import { PartySearchSelect } from '../../parties/components/PartySearchSelect'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import type { ReturnType, ReturnableInvoice } from '../types'

interface LinkedLineDraft {
  source_line_id: string
  item_id: string
  quantity: string
  condition: 'good' | 'damaged'
}

interface LegacyLineDraft {
  item_id: string
  item_label: string
  item_unit: ItemUnit | null
  quantity: string
  unit_price: string
  legacy_unit_cost: string
  condition: 'good' | 'damaged'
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
      const res = await apiClient.get<ApiEnvelope<ReturnableInvoice[]> & { meta?: { has_more?: boolean; total_matching?: number } }>('/returns/returnable-invoices', {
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

      return apiClient.post('/returns', payload, {
        headers: { 'Idempotency-Key': idemKey },
      })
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
      setFieldErrors(extractApiFieldErrors(err))
      setFormError(extractApiErrorMessage(err, 'تعذر حفظ المرتجع'))
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!partyId) return setFormError('يرجى اختيار الطرف أولاً')

    if (isLegacy) {
      if (legacyReason.trim().length < 5) {
        return setFormError('يرجى كتابة سبب واضح للمرتجع التاريخي (5 أحرف على الأقل)')
      }
      for (const [idx, l] of legacyLines.entries()) {
        if (!l.item_id) return setFormError(`يرجى اختيار الصنف في السطر رقم ${idx + 1}`)
        if (!isPositiveQty(l.quantity)) return setFormError(`الكمية غير صالحة في السطر رقم ${idx + 1}`)
        if (l.item_unit === 'piece' && !isWholePositiveQty(l.quantity)) {
          return setFormError(`الكمية في السطر رقم ${idx + 1} يجب أن تكون عدداً صحيحاً من القطع`)
        }
        if (!isNonNegativeMoney(l.unit_price) || l.unit_price.trim() === '') {
          return setFormError(`يرجى إدخال السعر في السطر رقم ${idx + 1}`)
        }
        if (tab === 'sales_return' && (!isNonNegativeMoney(l.legacy_unit_cost) || compareDecimal(l.legacy_unit_cost, '0', 2) <= 0)) {
          return setFormError(`يرجى إدخال تكلفة الوحدة الموثقة في السطر رقم ${idx + 1}`)
        }
      }
    } else {
      if (!selectedInvoice) return setFormError('يرجى اختيار الفاتورة الأصلية المرتبط بها المرتجع')
      const qtyBySourceLine: Record<string, string> = {}
      for (const [idx, l] of linkedLines.entries()) {
        const src = selectedInvoice.lines.find((sl) => String(sl.line_id) === l.source_line_id)
        if (!src) {
          document.getElementById(`ret_src_line_${idx}`)?.focus()
          return setFormError(`يرجى اختيار بند الفاتورة في السطر رقم ${idx + 1}`)
        }
        if (!isPositiveQty(l.quantity)) {
          document.getElementById(`ret_qty_${idx}`)?.focus()
          return setFormError(`الكمية غير صالحة في السطر رقم ${idx + 1}`)
        }
        if (src.item_unit === 'piece' && !isWholePositiveQty(l.quantity)) {
          document.getElementById(`ret_qty_${idx}`)?.focus()
          return setFormError(`الكمية في السطر رقم ${idx + 1} يجب أن تكون عدداً صحيحاً من القطع`)
        }
        const nextTotal = sumDecimal([qtyBySourceLine[l.source_line_id] ?? '0.000', l.quantity.trim()], 3)
        qtyBySourceLine[l.source_line_id] = nextTotal
        if (compareDecimal(nextTotal, src.returnable_qty, 3) > 0) {
          document.getElementById(`ret_qty_${idx}`)?.focus()
          return setFormError(
            `مجموع الكميات المطلوبة لبند (${src.item_name}) هو ${formatQty(nextTotal)} وأكبر من المتبقي القابل للإرجاع (${formatQty(src.returnable_qty)})`,
          )
        }
      }
    }

    if (refunded.trim() && !isNonNegativeMoney(refunded)) {
      return setFormError('صيغة المبلغ المردود كاش غير صحيحة')
    }
    if (compareDecimal(safeRefundPreview, returnTotalPreview, 2) > 0) {
      return setFormError('المبلغ المردود كاش لا يمكن أن يزيد عن إجمالي المرتجع')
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
            onSelect={(nextId, party) => {
              setPartyId(nextId)
              setPartyLabel(party ? party.name : '')
              setOriginalInvoiceId('')
              setLinkedLines([{ source_line_id: '', item_id: '', quantity: '', condition: 'good' }])
            }}
          />
          <TextInputField id="ret_date" label="تاريخ المرتجع" type="date" dir="ltr" value={returnDate} onChange={setReturnDate} />
        </div>

        {isOwner ? (
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
            <input
              type="checkbox"
              checked={isLegacy}
              onChange={(e) => {
                setIsLegacy(e.target.checked)
                setFormError(null)
              }}
              className="h-4 w-4 rounded border-amber-400"
            />
            <span>مرتجع تاريخي بدون فاتورة أصلية على النظام (يتطلب صلاحية المالك وسبب وتكلفة موثقة)</span>
          </label>
        ) : null}

        {isLegacy ? (
          <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/40 p-3">
            <TextInputField
              id="ret_legacy_reason"
              label="سبب المرتجع التاريخي ومرجعه الدفتري"
              compact
              value={legacyReason}
              onChange={setLegacyReason}
              placeholder="مثال: مرتجع من فاتورة ورقية قديمة رقم 44 قبل تشغيل البرنامج"
            />
            {legacyLines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-4">
                <div className="col-span-2">
                  <ItemSearchSelect
                    id={`ret_leg_item_${idx}`}
                    label={`الصنف #${idx + 1}`}
                    itemType={tab === 'sales_return' ? 'finished' : undefined}
                    selectedId={line.item_id}
                    initialLabel={line.item_label}
                    onSelect={(nextId, item) =>
                      setLegacyLines((prev) =>
                        prev.map((r, i) =>
                          i === idx
                            ? {
                                ...r,
                                item_id: nextId,
                                item_label: item ? `${item.name} (${ITEM_SHORT_UNIT_LABELS[item.unit]})` : '',
                                item_unit: item?.unit ?? null,
                              }
                            : r,
                        ),
                      )
                    }
                  />
                </div>
                <TextInputField
                  id={`ret_leg_qty_${idx}`}
                  label="الكمية"
                  compact
                  inputMode="decimal"
                  dir="auto"
                  value={line.quantity}
                  onChange={(v) => setLegacyLines((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: v } : r)))}
                />
                <TextInputField
                  id={`ret_leg_price_${idx}`}
                  label="سعر المرتجع"
                  compact
                  inputMode="decimal"
                  dir="auto"
                  value={line.unit_price}
                  onChange={(v) => setLegacyLines((prev) => prev.map((r, i) => (i === idx ? { ...r, unit_price: v } : r)))}
                />
                {tab === 'sales_return' ? (
                  <>
                    <TextInputField
                      id={`ret_leg_cost_${idx}`}
                      label="تكلفة الوحدة الموثقة"
                      compact
                      inputMode="decimal"
                      dir="auto"
                      value={line.legacy_unit_cost}
                      onChange={(v) =>
                        setLegacyLines((prev) => prev.map((r, i) => (i === idx ? { ...r, legacy_unit_cost: v } : r)))
                      }
                    />
                    <SelectField
                      id={`ret_leg_cond_${idx}`}
                      label="الحالة"
                      compact
                      value={line.condition}
                      onChange={(v) =>
                        setLegacyLines((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, condition: v as 'good' | 'damaged' } : r)),
                        )
                      }
                      options={[
                        { value: 'good', label: 'سليم' },
                        { value: 'damaged', label: 'تالف / فرز تاني' },
                      ]}
                    />
                  </>
                ) : null}
                {legacyLines.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setLegacyLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>حذف</span>
                  </button>
                ) : null}
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setLegacyLines((prev) => [
                  ...prev,
                  { item_id: '', item_label: '', item_unit: null, quantity: '', unit_price: '', legacy_unit_cost: '', condition: 'good' },
                ])
              }
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-amber-400 bg-white px-3 text-xs font-semibold text-amber-900"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة صنف تاريخي</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {!partyId ? (
              <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600">
                اختر {tab === 'sales_return' ? 'التاجر' : 'المورد'} أولاً لعرض فواتيره القابلة للإرجاع.
              </p>
            ) : returnableQuery.isError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                <span>تعذر تحميل الفواتير القابلة للإرجاع — تحقق من الاتصال بالخادم.</span>
                <button
                  type="button"
                  onClick={() => void returnableQuery.refetch()}
                  className="rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800"
                >
                  إعادة المحاولة
                </button>
              </div>
            ) : returnableQuery.isLoading ? (
              <p className="text-xs text-slate-500">جاري جلب الفواتير القابلة للإرجاع...</p>
            ) : returnableInvoices.length === 0 && !debouncedInvSearch ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                لا توجد فواتير معتمدة بها كميات متبقية قابلة للإرجاع لهذا الطرف.
              </p>
            ) : (
              <>
                <TextInputField
                  id="ret_inv_search"
                  label="ابحث برقم الفاتورة الأصلية (إن كانت كثيرة)"
                  compact
                  value={invoiceSearch}
                  onChange={setInvoiceSearch}
                  placeholder="مثال: 000012"
                />
                {hasMoreInvoices ? (
                  <p className="text-[11px] text-amber-800">يُعرض أحدث 100 فاتورة — استخدم البحث أعلاه للوصول لباقي الفواتير.</p>
                ) : null}
                {Object.keys(fieldErrors).length > 0 ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    {Object.values(fieldErrors).map((m, i) => (
                      <p key={i}>• {m}</p>
                    ))}
                  </div>
                ) : null}
                <SelectField
                  id="ret_original_inv"
                  label="الفاتورة الأصلية"
                  value={originalInvoiceId}
                  onChange={(nextInvId) => {
                    setOriginalInvoiceId(nextInvId)
                    setLinkedLines([{ source_line_id: '', item_id: '', quantity: '', condition: 'good' }])
                  }}
                  options={[
                    { value: '', label: 'اختر الفاتورة الأصلية...' },
                    ...returnableInvoices.map((inv) => ({
                      value: String(inv.id),
                      label: `فاتورة ${inv.invoice_number} — ${formatArabicDate(inv.invoice_date)} (${formatMoney(inv.total_amount)} ج)`,
                    })),
                  ]}
                />

                {selectedInvoice ? (
                  <div className="space-y-2">
                    {linkedLines.map((line, idx) => {
                      const srcLine = selectedInvoice.lines.find((sl) => String(sl.line_id) === line.source_line_id)
                      return (
                        <div key={idx} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <div className="sm:col-span-2">
                              <SelectField
                                id={`ret_src_line_${idx}`}
                                label={`بند الفاتورة #${idx + 1}`}
                                compact
                                value={line.source_line_id}
                                onChange={(val) => {
                                  const matched = selectedInvoice.lines.find((sl) => String(sl.line_id) === val)
                                  setLinkedLines((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, source_line_id: val, item_id: matched ? String(matched.item_id) : '' }
                                        : r,
                                    ),
                                  )
                                }}
                                options={[
                                  { value: '', label: 'اختر البند...' },
                                  ...selectedInvoice.lines.map((sl) => ({
                                    value: String(sl.line_id),
                                    label: `${sl.item_name} — متبقي للإرجاع: ${formatQty(sl.returnable_qty)} ${ITEM_SHORT_UNIT_LABELS[sl.item_unit]} (${formatMoney(sl.net_unit_price)} ج)`,
                                  })),
                                ]}
                              />
                            </div>
                            <TextInputField
                              id={`ret_qty_${idx}`}
                              label="الكمية المرتجعة"
                              compact
                              inputMode="decimal"
                              dir="auto"
                              value={line.quantity}
                              onChange={(v) =>
                                setLinkedLines((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: v } : r)))
                              }
                            />
                          </div>

                          {srcLine ? (
                            <p className="text-[11px] text-slate-600">
                              الأصلي: <strong className="num-ltr">{formatQty(srcLine.original_qty)}</strong> • مرتجع سابق:{' '}
                              <strong className="num-ltr">{formatQty(srcLine.returned_qty)}</strong> • المتاح:{' '}
                              <strong className="num-ltr text-[#1E3A5F]">{formatQty(srcLine.returnable_qty)}</strong>{' '}
                              {ITEM_SHORT_UNIT_LABELS[srcLine.item_unit]} • السعر الصافي:{' '}
                              <strong className="num-ltr">{formatMoney(srcLine.net_unit_price)}</strong> ج
                              {srcLine.lot_id ? ` • دفعة المورد #${srcLine.lot_id}` : ''}
                            </p>
                          ) : null}

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {tab === 'sales_return' ? (
                              <div className="w-full sm:w-72">
                                <SelectField
                                  id={`ret_cond_${idx}`}
                                  label="حالة البضاعة الراجعة"
                                  compact
                                  value={line.condition}
                                  onChange={(v) =>
                                    setLinkedLines((prev) =>
                                      prev.map((r, i) => (i === idx ? { ...r, condition: v as 'good' | 'damaged' } : r)),
                                    )
                                  }
                                  options={[
                                    { value: 'good', label: 'سليم (يرجع للمخزن ويعكس التكلفة)' },
                                    { value: 'damaged', label: 'تالف / فرز تاني (يُفصل عن السليم)' },
                                  ]}
                                />
                              </div>
                            ) : (
                              <span />
                            )}
                            {linkedLines.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => setLinkedLines((prev) => prev.filter((_, i) => i !== idx))}
                                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>حذف البند</span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      )
                    })}

                    <button
                      type="button"
                      onClick={() =>
                        setLinkedLines((prev) => [...prev, { source_line_id: '', item_id: '', quantity: '', condition: 'good' }])
                      }
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-700"
                    >
                      <Plus className="h-4 w-4" />
                      <span>إضافة بند آخر من نفس الفاتورة</span>
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        )}

        <TextInputField
          id="ret_refund"
          label={tab === 'sales_return' ? 'المبلغ المردود كاش للتاجر (اختياري)' : 'المبلغ المسترد كاش من المورد (اختياري)'}
          inputMode="decimal"
          dir="auto"
          value={refunded}
          onChange={setRefunded}
          placeholder="0"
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
