import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { apiClient, extractApiErrorMessage } from '../../../shared/api/client'
import type { PaginatedEnvelope } from '../../../shared/api/types'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { FilterTabs } from '../../../shared/components/FilterTabs'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { PageHeader } from '../../../shared/components/PageHeader'
import { SelectField } from '../../../shared/components/SelectField'
import { compareDecimal, mulDecimal, subDecimal, sumDecimal } from '../../../shared/utils/decimalCalc'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { isNonNegativeMoney, isPositiveQty, isWholePositiveQty } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { useItemsQuery } from '../../catalog/hooks/useItemsQuery'
import { ITEM_SHORT_UNIT_LABELS, type ItemUnit } from '../../catalog/types'
import { PartySearchSelect } from '../../parties/components/PartySearchSelect'
import { todayIso } from '../../purchases/utils/purchaseCalculations'

type ReturnType = 'sales_return' | 'purchase_return'

interface ReturnDoc {
  id: number
  return_number: string
  type: ReturnType
  party_name: string
  return_date: string
  total_amount: string
  refunded_amount: string
  status: 'posted' | 'cancelled'
  items: { id: number; item_name: string; item_unit: ItemUnit; quantity: string; condition: 'good' | 'damaged' }[]
}

export function ReturnsPage() {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [tab, setTab] = useState<ReturnType>('sales_return')
  const [modalOpen, setModalOpen] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [partyId, setPartyId] = useState('')
  const [partyLabel, setPartyLabel] = useState('')
  const [returnDate, setReturnDate] = useState(todayIso())
  const [refunded, setRefunded] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState([{ item_id: '', quantity: '', unit_price: '', condition: 'good' as 'good' | 'damaged' }])
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null)

  const listQuery = useQuery({
    queryKey: ['returns', factoryKey, tab],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get<PaginatedEnvelope<ReturnDoc>>('/returns', {
        params: { type: tab, per_page: 50 },
        signal,
      })
      return res.data
    },
    enabled: Boolean(factoryKey),
  })

  const finishedItemsQuery = useItemsQuery({
    type: 'finished',
    active_only: true,
    per_page: 100,
  })
  const fabricItemsQuery = useItemsQuery({
    type: 'fabric',
    active_only: true,
    per_page: 100,
  })
  const supplyItemsQuery = useItemsQuery({
    type: 'supply',
    active_only: true,
    per_page: 100,
  })
  const items =
    tab === 'sales_return'
      ? (finishedItemsQuery.data?.data ?? [])
      : [...(fabricItemsQuery.data?.data ?? []), ...(supplyItemsQuery.data?.data ?? [])]

  const returnTotalPreview = sumDecimal(
    lines.map((l) =>
      isPositiveQty(l.quantity) && isNonNegativeMoney(l.unit_price) && l.unit_price.trim() !== ''
        ? mulDecimal(l.quantity.trim(), l.unit_price.trim(), 2)
        : '0.00',
    ),
    2,
  )
  const safeRefundPreview = refunded.trim() && isNonNegativeMoney(refunded) ? refunded.trim() : '0.00'
  const netDeductPreview = subDecimal(returnTotalPreview, safeRefundPreview, 2)

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['returns', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
    ])

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/returns', {
        type: tab,
        party_id: Number(partyId),
        return_date: returnDate,
        refunded_amount: refunded.trim() || '0.00',
        notes: notes.trim() || null,
        items: lines.map((l) => ({
          item_id: Number(l.item_id),
          quantity: l.quantity.trim(),
          unit_price: l.unit_price.trim(),
          condition: l.condition,
        })),
      }),
    onSuccess: async () => {
      await invalidate()
      setModalOpen(false)
      setBanner('تم تسجيل فاتورة المرتجع وتحديث المخزن والحساب بنجاح')
    },
    onError: (err) => setFormError(extractApiErrorMessage(err, 'تعذر حفظ المرتجع')),
  })

  const cancelMutation = useMutation({
    mutationFn: (id: number) => apiClient.post(`/returns/${id}/cancel`),
    onSuccess: async () => {
      setConfirmCancelId(null)
      await invalidate()
      setErrorBanner(null)
      setBanner('تم إلغاء المرتجع وعكس أثره بنجاح')
    },
    onError: (err) => {
      setConfirmCancelId(null)
      setErrorBanner(extractApiErrorMessage(err, 'تعذر إلغاء المرتجع'))
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!partyId) return setFormError('يرجى اختيار الطرف')
    for (const [idx, l] of lines.entries()) {
      if (!l.item_id) return setFormError(`يرجى اختيار الصنف في السطر رقم ${idx + 1}`)
      if (!isPositiveQty(l.quantity)) return setFormError(`الكمية غير صالحة في السطر رقم ${idx + 1}`)
      const itemObj = items.find((it) => String(it.id) === l.item_id)
      if (itemObj?.unit === 'piece' && !isWholePositiveQty(l.quantity)) {
        return setFormError(`الكمية في السطر رقم ${idx + 1} يجب أن تكون عدداً صحيحاً من القطع`)
      }
      if (!isNonNegativeMoney(l.unit_price) || l.unit_price.trim() === '') {
        return setFormError(`يرجى إدخال السعر في السطر رقم ${idx + 1}`)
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

  const docs = listQuery.data?.data ?? []

  return (
    <div className="space-y-5">
      <PageHeader
        title="المرتجعات والتوالف"
        description="تسجيل مرتجعات التجار (سليم / فرز تاني) ومرتجعات الموردين بفاتورة مستقلة."
        actions={
          <button
            type="button"
            onClick={() => {
              setPartyId('')
              setPartyLabel('')
              setReturnDate(todayIso())
              setRefunded('')
              setNotes('')
              setLines([{ item_id: '', quantity: '', unit_price: '', condition: 'good' }])
              setFormError(null)
              setModalOpen(true)
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
          >
            <Plus className="h-4 w-4" />
            <span>{tab === 'sales_return' ? 'مرتجع من تاجر' : 'مرتجع لمورد'}</span>
          </button>
        }
      />

      <FilterTabs
        ariaLabel="نوع المرتجعات"
        active={tab}
        onChange={setTab}
        options={[
          { value: 'sales_return', label: 'مرتجعات التجار' },
          { value: 'purchase_return', label: 'مرتجعات الموردين' },
        ]}
      />

      {banner ? <AlertBanner variant="success" message={banner} /> : null}
      {errorBanner ? <AlertBanner variant="error" message={errorBanner} /> : null}

      {listQuery.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          جاري تحميل المرتجعات...
        </div>
      ) : docs.length === 0 ? (
        <EmptyState
          title="لا توجد فواتير مرتجع مسجلة"
          description="المرتجع يُسجل بفاتورة مستقلة حتى تبقى الفواتير الأصلية وكشوف الحساب سليمة تماماً."
        />
      ) : (
        <div className="space-y-3">
          {docs.map((doc) => (
            <div key={doc.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">{doc.party_name}</p>
                  <p className="text-xs text-slate-500">
                    <span className="num-ltr">{doc.return_number}</span> •{' '}
                    <span className="num-ltr">{formatArabicDate(doc.return_date)}</span>
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-left text-xs">
                    <p className="font-bold text-slate-900">
                      <span className="num-ltr">{formatMoney(doc.total_amount)}</span> جنيه
                    </p>
                    {Number(doc.refunded_amount) > 0 ? (
                      <p className="text-emerald-800">
                        رد كاش: <span className="num-ltr">{formatMoney(doc.refunded_amount)}</span>
                      </p>
                    ) : null}
                  </div>
                  {doc.status === 'posted' ? (
                    confirmCancelId === doc.id ? (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={cancelMutation.isPending}
                          onClick={() => cancelMutation.mutate(doc.id)}
                          className="min-h-9 rounded-lg bg-red-700 px-3 text-xs font-semibold text-white disabled:opacity-60"
                        >
                          تأكيد الإلغاء
                        </button>
                        <button
                          type="button"
                          disabled={cancelMutation.isPending}
                          onClick={() => setConfirmCancelId(null)}
                          className="min-h-9 rounded-lg border border-slate-300 px-2.5 text-xs font-semibold text-slate-700"
                        >
                          تراجع
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={cancelMutation.isPending}
                        onClick={() => setConfirmCancelId(doc.id)}
                        className="min-h-9 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        إلغاء
                      </button>
                    )
                  ) : (
                    <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                      ملغي
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-700">
                {doc.items.map((l) => (
                  <span key={l.id} className="rounded-md bg-slate-100 px-2.5 py-1">
                    {l.item_name}: <strong className="num-ltr">{formatQty(l.quantity)}</strong>{' '}
                    {ITEM_SHORT_UNIT_LABELS[l.item_unit]} ({l.condition === 'good' ? 'سليم' : 'تالف'})
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen ? (
        <ModalDialog
          title={tab === 'sales_return' ? 'فاتورة مرتجع من تاجر' : 'فاتورة مرتجع لمورد'}
          maxWidthClass="max-w-2xl"
          onClose={() => setModalOpen(false)}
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
                }}
              />
              <TextInputField id="ret_date" label="التاريخ" type="date" dir="ltr" value={returnDate} onChange={setReturnDate} />
            </div>
            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-4">
                  <div className="col-span-2">
                    <SelectField
                      id={`ret_item_${idx}`}
                      label={`الصنف #${idx + 1}`}
                      compact
                      value={line.item_id}
                      onChange={(v) => setLines((prev) => prev.map((r, i) => (i === idx ? { ...r, item_id: v } : r)))}
                      options={[
                        { value: '', label: 'اختر الصنف...' },
                        ...items.map((i) => ({ value: String(i.id), label: `${i.name} (${ITEM_SHORT_UNIT_LABELS[i.unit]})` })),
                      ]}
                    />
                  </div>
                  <TextInputField
                    id={`ret_qty_${idx}`}
                    label="الكمية"
                    compact
                    inputMode="decimal"
                    dir="auto"
                    value={line.quantity}
                    onChange={(v) => setLines((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: v } : r)))}
                  />
                  <TextInputField
                    id={`ret_price_${idx}`}
                    label="السعر"
                    compact
                    inputMode="decimal"
                    dir="auto"
                    value={line.unit_price}
                    onChange={(v) => setLines((prev) => prev.map((r, i) => (i === idx ? { ...r, unit_price: v } : r)))}
                  />
                  {tab === 'sales_return' ? (
                    <div className="col-span-2">
                      <SelectField
                        id={`ret_cond_${idx}`}
                        label="حالة البضاعة الراجعة"
                        compact
                        value={line.condition}
                        onChange={(v) =>
                          setLines((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, condition: v as 'good' | 'damaged' } : r)),
                          )
                        }
                        options={[
                          { value: 'good', label: 'سليم (يرجع للمخزن القابل للبيع)' },
                          { value: 'damaged', label: 'تالف / فرز تاني (يُفصل عن السليم)' },
                        ]}
                      />
                    </div>
                  ) : null}
                  {lines.length > 1 ? (
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [...prev, { item_id: '', quantity: '', unit_price: '', condition: 'good' }])
                }
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-700"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة صنف آخر</span>
              </button>
            </div>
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
            <ModalFormActions onCancel={() => setModalOpen(false)} isSaving={createMutation.isPending} saveLabel="حفظ المرتجع" />
          </form>
        </ModalDialog>
      ) : null}
    </div>
  )
}
