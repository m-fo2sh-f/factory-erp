import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { extractApiErrorMessage } from '../../../shared/api/client'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { PaginationControls } from '../../../shared/components/PaginationControls'
import { SelectField } from '../../../shared/components/SelectField'
import { formatArabicDate, formatQty } from '../../../shared/utils/formatters'
import { isNonNegativeQty, isPositiveQty } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { useItemsQuery } from '../../catalog/hooks/useItemsQuery'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import { createStockAdjustmentRequest, fetchStockAdjustments } from '../api/productionApi'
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
  const [itemId, setItemId] = useState('')
  const [adjType, setAdjType] = useState<StockAdjustmentType>('count_correction')
  const [quantity, setQuantity] = useState('')
  const [unitCost, setUnitCost] = useState('')
  const [adjDate, setAdjDate] = useState(todayIso())
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const listQuery = useQuery({
    queryKey: ['stock-adjustments', factoryKey, page],
    queryFn: ({ signal }) => fetchStockAdjustments(page, signal),
    enabled: Boolean(factoryKey),
  })
  const itemsQuery = useItemsQuery({ active_only: true, per_page: 100 })
  const items = itemsQuery.data?.data ?? []

  const mutation = useMutation({
    mutationFn: () =>
      createStockAdjustmentRequest({
        item_id: Number(itemId),
        adjustment_type: adjType,
        quantity: quantity.trim(),
        unit_cost: unitCost.trim() || null,
        adjustment_date: adjDate,
        notes: notes.trim() || null,
      }),
    onSuccess: async (saved) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['stock-adjustments', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
      ])
      setModalOpen(false)
      setBanner(`تم تسجيل حركة التسوية ${saved.adjustment_number} بنجاح`)
    },
    onError: (err) => setFormError(extractApiErrorMessage(err, 'تعذر حفظ التسوية')),
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!itemId) return setFormError('يرجى اختيار الصنف')
    const validQty = adjType === 'count_correction' ? isNonNegativeQty(quantity) : isPositiveQty(quantity)
    if (!validQty) return setFormError('يرجى إدخال كمية صحيحة')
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
            setAdjType('count_correction')
            setQuantity('')
            setUnitCost('')
            setAdjDate(todayIso())
            setNotes('')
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

      {listQuery.isLoading ? (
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
                </div>
              </div>
            ))}
          </div>
          <PaginationControls meta={listQuery.data?.meta} onPageChange={setPage} />
        </>
      )}

      {modalOpen ? (
        <ModalDialog title="تسوية جرد / رصيد مخزن" onClose={() => setModalOpen(false)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError ? <AlertBanner variant="error" message={formError} /> : null}
            <SelectField
              id="adj_type"
              label="نوع الحركة"
              value={adjType}
              onChange={(val) => setAdjType(val as StockAdjustmentType)}
              options={TYPE_OPTIONS}
            />
            <SelectField
              id="adj_item"
              label="الصنف"
              value={itemId}
              onChange={setItemId}
              options={[
                { value: '', label: 'اختر الصنف...' },
                ...items.map((i) => ({
                  value: String(i.id),
                  label: `${i.name} (${ITEM_SHORT_UNIT_LABELS[i.unit]})`,
                })),
              ]}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextInputField
                id="adj_qty"
                label={adjType === 'count_correction' ? 'الرصيد الفعلي على الرف' : 'الكمية'}
                inputMode="decimal"
                dir="auto"
                value={quantity}
                onChange={setQuantity}
              />
              <TextInputField
                id="adj_date"
                label="التاريخ"
                type="date"
                dir="ltr"
                value={adjDate}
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
