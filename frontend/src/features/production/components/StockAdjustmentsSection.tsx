import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { createIdempotencyKey, extractApiErrorMessage, extractApiFieldErrors } from '../../../shared/api/client'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { PaginationControls } from '../../../shared/components/PaginationControls'
import { SelectField } from '../../../shared/components/SelectField'
import { focusFirstFieldError } from '../../../shared/utils/focusFirstError'
import { formatArabicDate, formatQty } from '../../../shared/utils/formatters'
import { isNonNegativeQty, isPositiveQty } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { ItemSearchSelect } from '../../catalog/components/ItemSearchSelect'
import { ITEM_SHORT_UNIT_LABELS, type CatalogItem } from '../../catalog/types'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import {
  cancelStockAdjustmentRequest,
  createStockAdjustmentRequest,
  fetchStockAdjustments,
} from '../api/productionApi'
import { ADJUSTMENT_TYPE_LABELS, type StockAdjustmentType } from '../types'

const TYPE_OPTIONS = (Object.entries(ADJUSTMENT_TYPE_LABELS) as [StockAdjustmentType, string][]).map(
  ([value, label]) => ({ value, label }),
)

export function StockAdjustmentsSection() {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [page, setPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null)
  const [itemId, setItemId] = useState('')
  const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null)
  const [adjType, setAdjType] = useState<StockAdjustmentType>('count_correction')
  const [quantity, setQuantity] = useState('')
  const [unitCost, setUnitCost] = useState('')
  const [adjDate, setAdjDate] = useState(todayIso())
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null)

  const listQuery = useQuery({
    queryKey: ['stock-adjustments', factoryKey, page],
    queryFn: ({ signal }) => fetchStockAdjustments(page, signal),
    enabled: Boolean(factoryKey),
  })

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        item_id: Number(itemId),
        adjustment_type: adjType,
        quantity: quantity.trim(),
        unit_cost: unitCost.trim() || null,
        adjustment_date: adjDate,
        notes: notes.trim() || null,
      }
      const sig = JSON.stringify(payload)
      const key = submitKeyRef.current?.sig === sig ? submitKeyRef.current.key : createIdempotencyKey()
      submitKeyRef.current = { sig, key }
      return createStockAdjustmentRequest(payload, key)
    },
    onSuccess: async (saved) => {
      submitKeyRef.current = null
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['stock-adjustments', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
      ])
      setModalOpen(false)
      setErrorBanner(null)
      setBanner(`تم تسجيل حركة التسوية ${saved.adjustment_number} بنجاح`)
    },
    onError: (err) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) submitKeyRef.current = null
      const extracted = extractApiFieldErrors(err)
      setFieldErrors(extracted)
      focusFirstFieldError(extracted, (k) => {
        if (k === 'item_id') return 'adj_item'
        if (k === 'quantity') return 'adj_qty'
        if (k === 'adjustment_date') return 'adj_date'
        if (k === 'unit_cost') return 'adj_cost'
        return null
      })
      setFormError(extractApiErrorMessage(err, 'تعذر حفظ التسوية'))
    },
  })

  const cancelKeysRef = useRef<Map<number, string>>(new Map())
  const cancelMutation = useMutation({
    mutationFn: (id: number) => {
      const existing = cancelKeysRef.current.get(id)
      const key = existing ?? createIdempotencyKey()
      if (!existing) cancelKeysRef.current.set(id, key)
      return cancelStockAdjustmentRequest(id, key)
    },
    onSuccess: async (cancelled, id) => {
      cancelKeysRef.current.delete(id)
      setConfirmCancelId(null)
      setErrorBanner(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['stock-adjustments', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
      ])
      setBanner(`تم إلغاء التسوية ${cancelled.adjustment_number} وعكس أثرها على المخزن`)
    },
    onError: (err, id) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) cancelKeysRef.current.delete(id)
      setConfirmCancelId(null)
      setErrorBanner(extractApiErrorMessage(err, 'تعذر إلغاء حركة التسوية'))
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setFieldErrors({})
    const errs: Record<string, string> = {}
    if (!itemId) errs.item_id = 'يرجى اختيار الصنف'
    const validQty = adjType === 'count_correction' ? isNonNegativeQty(quantity) : isPositiveQty(quantity)
    if (!validQty) errs.quantity = 'يرجى إدخال كمية صحيحة'
    const first = Object.values(errs)[0]
    if (first) {
      setFieldErrors(errs)
      setFormError(first)
      focusFirstFieldError(errs, (k) => (k === 'item_id' ? 'adj_item' : 'adj_qty'))
      return
    }
    mutation.mutate()
  }

  const adjustments = listQuery.data?.data ?? []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          تسوية الجرد الفعلي للأرفف والخيوط، أو إدخال رصيد افتتاحي، أو إصلاح وإعدام التوالف.
        </p>
        <button
          type="button"
          onClick={() => {
            setItemId('')
            setSelectedItem(null)
            setAdjType('count_correction')
            setQuantity('')
            setUnitCost('')
            setAdjDate(todayIso())
            setNotes('')
            setFieldErrors({})
            setFormError(null)
            setModalOpen(true)
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
        >
          <Plus className="h-4 w-4" />
          <span>تسوية جرد / رصيد</span>
        </button>
      </div>

      {banner ? <AlertBanner variant="success" message={banner} /> : null}
      {errorBanner ? <AlertBanner variant="error" message={errorBanner} /> : null}

      {listQuery.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          <span>تعذر تحميل سجل التسويات — تحقق من الاتصال بالخادم.</span>
          <button type="button" onClick={() => void listQuery.refetch()} className="rounded border border-red-300 bg-white px-3 py-1 font-semibold text-red-800">
            إعادة المحاولة
          </button>
        </div>
      ) : listQuery.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          جاري تحميل سجل التسويات...
        </div>
      ) : adjustments.length === 0 ? (
        <EmptyState
          title="لا توجد تسويات مخزن مسجلة بعد"
          description="استخدم التسوية لمطابقة الرصيد الفعلي على الرف أو تسجيل رصيد بداية العمل."
        />
      ) : (
        <>
          <div className="space-y-3">
            {adjustments.map((adj) => (
              <div key={adj.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">
                      {adj.item_name} — {ADJUSTMENT_TYPE_LABELS[adj.adjustment_type]}
                    </p>
                    <p className="text-xs text-slate-500">
                      <span className="num-ltr">{adj.adjustment_number}</span> •{' '}
                      <span className="num-ltr">{formatArabicDate(adj.adjustment_date)}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-left text-xs">
                      <p className="font-bold text-slate-900">
                        الفرق: <span className="num-ltr">{formatQty(adj.diff_qty)}</span>{' '}
                        {ITEM_SHORT_UNIT_LABELS[adj.item_unit]}
                      </p>
                      <p className="text-slate-600">
                        قبل: <span className="num-ltr">{formatQty(adj.system_qty_before)}</span> → بعد:{' '}
                        <span className="num-ltr font-semibold">{formatQty(adj.actual_qty_after)}</span>
                      </p>
                    </div>
                    {adj.status === 'posted' ? (
                      confirmCancelId === adj.id ? (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={cancelMutation.isPending}
                            onClick={() => cancelMutation.mutate(adj.id)}
                            className="min-h-8 rounded-lg bg-red-700 px-2.5 text-xs font-semibold text-white disabled:opacity-60"
                          >
                            تأكيد الإلغاء
                          </button>
                          <button
                            type="button"
                            disabled={cancelMutation.isPending}
                            onClick={() => setConfirmCancelId(null)}
                            className="min-h-8 rounded-lg border border-slate-300 px-2 text-xs font-semibold text-slate-700"
                          >
                            تراجع
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={cancelMutation.isPending}
                          onClick={() => setConfirmCancelId(adj.id)}
                          className="min-h-8 rounded-lg border border-red-200 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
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
              </div>
            ))}
          </div>
          <PaginationControls meta={listQuery.data?.meta} onPageChange={setPage} />
        </>
      )}

      {modalOpen ? (
        <ModalDialog
          title="تسوية جرد / رصيد مخزن"
          hasUnsavedChanges={Boolean(itemId || quantity.trim() || notes.trim())}
          isSaving={mutation.isPending}
          onClose={() => setModalOpen(false)}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError ? <AlertBanner variant="error" message={formError} /> : null}
            <SelectField
              id="adj_type"
              label="نوع الحركة"
              disabled={mutation.isPending}
              value={adjType}
              onChange={(val) => setAdjType(val as StockAdjustmentType)}
              options={TYPE_OPTIONS}
            />
            <ItemSearchSelect
              id="adj_item"
              label="الصنف"
              compact={false}
              selectedId={itemId}
              initialLabel={selectedItem ? `${selectedItem.name} (${ITEM_SHORT_UNIT_LABELS[selectedItem.unit]})` : ''}
              disabled={mutation.isPending}
              error={fieldErrors.item_id}
              onSelect={(val, item) => {
                setItemId(val)
                setSelectedItem(item)
              }}
            />
            {selectedItem ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                الرصيد المسجل حالياً على النظام:{' '}
                <strong className="num-ltr text-slate-900">{selectedItem.current_stock}</strong>{' '}
                {ITEM_SHORT_UNIT_LABELS[selectedItem.unit]}
                {Number(selectedItem.damaged_stock) > 0 ? (
                  <span className="mr-2 text-amber-800">
                    (فرز تاني: <strong className="num-ltr">{selectedItem.damaged_stock}</strong>)
                  </span>
                ) : null}
              </div>
            ) : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextInputField
                id="adj_qty"
                label={adjType === 'count_correction' ? 'الرصيد الفعلي على الرف' : 'الكمية'}
                inputMode="decimal"
                dir="auto"
                value={quantity}
                error={fieldErrors.quantity}
                onChange={setQuantity}
              />
              <TextInputField
                id="adj_date"
                label="التاريخ"
                type="date"
                dir="ltr"
                value={adjDate}
                error={fieldErrors.adjustment_date}
                onChange={setAdjDate}
              />
            </div>
            {(adjType === 'opening_stock' || adjType === 'count_correction') ? (
              <TextInputField
                id="adj_cost"
                label="تكلفة الوحدة (اختياري)"
                inputMode="decimal"
                dir="auto"
                value={unitCost}
                error={fieldErrors.unit_cost}
                onChange={setUnitCost}
                placeholder="يستخدم السعر الافتراضي للصنف إن تُرك فارغاً"
              />
            ) : null}
            <TextAreaField id="adj_notes" label="السبب / ملاحظات (اختياري)" value={notes} onChange={setNotes} />
            <ModalFormActions onCancel={() => setModalOpen(false)} isSaving={mutation.isPending} saveLabel="حفظ التسوية" />
          </form>
        </ModalDialog>
      ) : null}
    </div>
  )
}
