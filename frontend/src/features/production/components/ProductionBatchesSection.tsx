import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { extractApiErrorMessage } from '../../../shared/api/client'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { PaginationControls } from '../../../shared/components/PaginationControls'
import { SelectField } from '../../../shared/components/SelectField'
import { mulDecimal } from '../../../shared/utils/decimalCalc'
import { formatQtyForUnit } from '../../../shared/utils/dozenDisplay'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { isNonNegativeQty, isPositiveQty } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { useItemsQuery } from '../../catalog/hooks/useItemsQuery'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import {
  cancelProductionBatchRequest,
  createProductionBatchRequest,
  fetchProductionBatches,
} from '../api/productionApi'

interface MaterialRow {
  item_id: string
  quantity_used: string
}

export function ProductionBatchesSection() {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [page, setPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null)

  const [finishedItemId, setFinishedItemId] = useState('')
  const [producedQty, setProducedQty] = useState('')
  const [batchDozens, setBatchDozens] = useState('')
  const [batchLoosePieces, setBatchLoosePieces] = useState('')
  const [wasteKg, setWasteKg] = useState('')
  const [batchDate, setBatchDate] = useState(todayIso())
  const [notes, setNotes] = useState('')
  const [materials, setMaterials] = useState<MaterialRow[]>([{ item_id: '', quantity_used: '' }])
  const [formError, setFormError] = useState<string | null>(null)

  const listQuery = useQuery({
    queryKey: ['production-batches', factoryKey, page],
    queryFn: ({ signal }) => fetchProductionBatches(page, signal),
    enabled: Boolean(factoryKey),
  })
  const finishedQuery = useItemsQuery({ type: 'finished', active_only: true, per_page: 100 })
  const fabricsQuery = useItemsQuery({ type: 'fabric', active_only: true, per_page: 100 })
  const suppliesQuery = useItemsQuery({ type: 'supply', active_only: true, per_page: 100 })

  const finishedItems = finishedQuery.data?.data ?? []
  const rawItems = useMemo(
    () => [...(fabricsQuery.data?.data ?? []), ...(suppliesQuery.data?.data ?? [])],
    [fabricsQuery.data, suppliesQuery.data],
  )

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['production-batches', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
    ])

  const createMutation = useMutation({
    mutationFn: () =>
      createProductionBatchRequest({
        finished_item_id: Number(finishedItemId),
        produced_quantity: producedQty.trim(),
        waste_kg: wasteKg.trim() || '0.000',
        batch_date: batchDate,
        notes: notes.trim() || null,
        materials: materials.map((m) => ({
          item_id: Number(m.item_id),
          quantity_used: m.quantity_used.trim(),
        })),
      }),
    onSuccess: async (saved) => {
      await invalidate()
      setModalOpen(false)
      setFormError(null)
      setBanner(`تم تسجيل تقفيل الشيفت ${saved.batch_code} وإضافة المنتج التام للمخزن`)
    },
    onError: (err) => setFormError(extractApiErrorMessage(err, 'تعذر حفظ تقفيل الشيفت')),
  })

  const cancelMutation = useMutation({
    mutationFn: (id: number) => cancelProductionBatchRequest(id),
    onSuccess: async (cancelled) => {
      await invalidate()
      setConfirmCancelId(null)
      setErrorBanner(null)
      setBanner(`تم إلغاء إذن التقفيل ${cancelled.batch_code} واسترجاع الخامات للمخزن`)
    },
    onError: (err) => setErrorBanner(extractApiErrorMessage(err, 'تعذر إلغاء إذن التقفيل')),
  })

  const prefillPackaging = (nextFinishedId: string, nextQty: string) => {
    const model = finishedItems.find((item) => String(item.id) === nextFinishedId)
    if (!model || !model.packaging_defaults?.length || !isPositiveQty(nextQty)) return
    const totalPieces = mulDecimal(nextQty, String(model.pieces_per_unit), 3)
    const pkgRows: MaterialRow[] = model.packaging_defaults.map((pkg) => ({
      item_id: String(pkg.supply_item_id),
      quantity_used: formatQty(mulDecimal(totalPieces, pkg.qty_per_piece, 3)).replace(/,/g, ''),
    }))
    setMaterials((prev) => {
      const fabricsOnly = prev.filter((row) => {
        const found = rawItems.find((r) => String(r.id) === row.item_id)
        return found?.type === 'fabric' || (!row.item_id && prev.length === 1)
      })
      const base = fabricsOnly.length > 0 ? fabricsOnly : [{ item_id: '', quantity_used: '' }]
      const filteredBase = base.filter((row) => row.item_id !== '')
      return [...filteredBase, ...pkgRows]
    })
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!finishedItemId) return setFormError('يرجى اختيار الموديل التام')
    if (!isPositiveQty(producedQty)) return setFormError('الكمية المنتجة يجب أن تكون أكبر من صفر')
    if (wasteKg.trim() !== '' && !isNonNegativeQty(wasteKg)) return setFormError('كمية الهالك غير صالحة')
    for (const [idx, m] of materials.entries()) {
      if (!m.item_id) return setFormError(`يرجى اختيار الخامة أو المستلزم في السطر رقم ${idx + 1}`)
      if (!isPositiveQty(m.quantity_used)) return setFormError(`الكمية المسحوبة غير صالحة في السطر رقم ${idx + 1}`)
    }
    createMutation.mutate()
  }

  const batches = listQuery.data?.data ?? []

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => {
            setFinishedItemId('')
            setProducedQty('')
            setBatchDozens('')
            setBatchLoosePieces('')
            setWasteKg('')
            setNotes('')
            setBatchDate(todayIso())
            setMaterials([{ item_id: '', quantity_used: '' }])
            setFormError(null)
            setModalOpen(true)
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
        >
          <Plus className="h-4 w-4" />
          <span>تسجيل تقفيل شيفت</span>
        </button>
      </div>

      {banner ? <AlertBanner variant="success" message={banner} /> : null}
      {errorBanner ? <AlertBanner variant="error" message={errorBanner} /> : null}

      {listQuery.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          جاري تحميل أذون التقفيل...
        </div>
      ) : batches.length === 0 ? (
        <EmptyState
          title="لا توجد أذون تقفيل مسجلة بعد"
          description="سجل كمية الشغل المتقفل في الشيفت ليُخصم القماش والتغليف تلقائياً ويدخل التام المخزن."
        />
      ) : (
        <>
          <div className="space-y-3">
            {batches.map((b) => (
              <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">
                      {b.finished_item_name} —{' '}
                      {formatQtyForUnit(
                        b.produced_quantity,
                        b.finished_item_unit,
                        ITEM_SHORT_UNIT_LABELS[b.finished_item_unit],
                        12,
                        true,
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      <span className="num-ltr">{b.batch_code}</span> •{' '}
                      <span className="num-ltr">{formatArabicDate(b.batch_date)}</span>
                      {Number(b.waste_kg) > 0 ? (
                        <>
                          {' '}
                          • هالك: <span className="num-ltr">{formatQty(b.waste_kg)}</span> كيلو
                        </>
                      ) : null}
                    </p>
                  </div>
                  <div className="text-left text-xs">
                    <p className="font-bold text-slate-900">
                      تكلفة الخام: <span className="num-ltr">{formatMoney(b.total_material_cost)}</span> جنيه
                    </p>
                    <p className="text-slate-600">
                      الوحدة: <span className="num-ltr">{formatMoney(b.unit_cost)}</span> جنيه
                    </p>
                  </div>
                </div>
                {b.status === 'posted' ? (
                  <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-2">
                    {confirmCancelId === b.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700"
                        >
                          تراجع
                        </button>
                        <button
                          type="button"
                          disabled={cancelMutation.isPending}
                          onClick={() => cancelMutation.mutate(b.id)}
                          className="min-h-9 rounded-lg bg-red-700 px-3 text-xs font-semibold text-white"
                        >
                          تأكيد الإلغاء
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(b.id)}
                        className="min-h-9 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        إلغاء الإذن
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="mt-2 inline-flex rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                    ملغي
                  </span>
                )}
              </div>
            ))}
          </div>
          <PaginationControls meta={listQuery.data?.meta} onPageChange={setPage} />
        </>
      )}

      {modalOpen ? (
        <ModalDialog
          title="تسجيل تقفيل شيفت"
          description="كل المنتجات التامة تُخزن بالقطعة — ويمكنك الإدخال بالقطعة مباشرة أو بالدستة والقطعة وتُخصم الخامات تلقائياً."
          maxWidthClass="max-w-2xl"
          onClose={() => setModalOpen(false)}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError ? <AlertBanner variant="error" message={formError} /> : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SelectField
                id="batch_finished"
                label="الموديل التام"
                value={finishedItemId}
                onChange={(val) => {
                  setFinishedItemId(val)
                  prefillPackaging(val, producedQty)
                }}
                options={[
                  { value: '', label: 'اختر الموديل...' },
                  ...finishedItems.map((i) => ({
                    value: String(i.id),
                    label: `${i.name} (${ITEM_SHORT_UNIT_LABELS[i.unit]})`,
                  })),
                ]}
              />
              <TextInputField id="batch_date" label="تاريخ الشيفت" type="date" dir="ltr" value={batchDate} onChange={setBatchDate} />
              <TextInputField
                id="batch_qty"
                label="الكمية المنتجة (قطعة)"
                inputMode="decimal"
                dir="auto"
                value={producedQty}
                onChange={(val) => {
                  setProducedQty(val)
                  setBatchDozens('')
                  setBatchLoosePieces('')
                }}
                placeholder="مثال: 120"
              />
              <TextInputField
                id="batch_waste"
                label="هالك قصاقيص (كيلو - اختياري)"
                inputMode="decimal"
                dir="auto"
                value={wasteKg}
                onChange={setWasteKg}
                placeholder="0"
              />
            </div>

            {finishedItems.find((i) => String(i.id) === finishedItemId)?.unit === 'piece' ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <span className="font-semibold text-slate-700">حاسبة سريعة بالدستة:</span>
                <label className="inline-flex items-center gap-1" htmlFor="batch_doz_calc">
                  <span>دستة</span>
                  <input
                    id="batch_doz_calc"
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    placeholder="0"
                    value={batchDozens}
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D/g, '')
                      setBatchDozens(d)
                      const total = (d ? Number(d) : 0) * 12 + (batchLoosePieces ? Number(batchLoosePieces) : 0)
                      setProducedQty(total > 0 ? String(total) : '')
                    }}
                    className="num-ltr h-8 w-14 rounded border border-slate-300 bg-white px-2 text-center font-semibold"
                  />
                </label>
                <span>+</span>
                <label className="inline-flex items-center gap-1" htmlFor="batch_pcs_calc">
                  <span>قطعة</span>
                  <input
                    id="batch_pcs_calc"
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    placeholder="0"
                    value={batchLoosePieces}
                    onChange={(e) => {
                      const p = e.target.value.replace(/\D/g, '')
                      setBatchLoosePieces(p)
                      const total = (batchDozens ? Number(batchDozens) : 0) * 12 + (p ? Number(p) : 0)
                      setProducedQty(total > 0 ? String(total) : '')
                    }}
                    className="num-ltr h-8 w-14 rounded border border-slate-300 bg-white px-2 text-center font-semibold"
                  />
                </label>
                {isPositiveQty(producedQty) ? (
                  <span className="mr-auto font-semibold text-[#1E3A5F]">
                    = {formatQtyForUnit(producedQty, 'piece', 'قطعة', 12, true)}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-800">الخامات والتغليف المسحوب</h3>
                {finishedItemId && isPositiveQty(producedQty) ? (
                  <button
                    type="button"
                    onClick={() => prefillPackaging(finishedItemId, producedQty)}
                    className="text-xs font-semibold text-[#1E3A5F] hover:underline"
                  >
                    حساب التغليف التلقائي
                  </button>
                ) : null}
              </div>
              {materials.map((row, idx) => (
                <div key={idx} className="flex items-end gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <div className="flex-1">
                    <SelectField
                      id={`mat_item_${idx}`}
                      label={`الخامة #${idx + 1}`}
                      compact
                      value={row.item_id}
                      onChange={(val) =>
                        setMaterials((prev) => prev.map((r, i) => (i === idx ? { ...r, item_id: val } : r)))
                      }
                      options={[
                        { value: '', label: 'اختر القماش أو المستلزم...' },
                        ...rawItems.map((i) => ({
                          value: String(i.id),
                          label: `${i.name} (${ITEM_SHORT_UNIT_LABELS[i.unit]})`,
                        })),
                      ]}
                    />
                  </div>
                  <div className="w-28">
                    <TextInputField
                      id={`mat_qty_${idx}`}
                      label="الكمية"
                      compact
                      inputMode="decimal"
                      dir="auto"
                      value={row.quantity_used}
                      onChange={(val) =>
                        setMaterials((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity_used: val } : r)))
                      }
                    />
                  </div>
                  {materials.length > 1 ? (
                    <button
                      type="button"
                      aria-label="حذف السطر"
                      onClick={() => setMaterials((prev) => prev.filter((_, i) => i !== idx))}
                      className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              ))}
              <button
                type="button"
                onClick={() => setMaterials((prev) => [...prev, { item_id: '', quantity_used: '' }])}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-700"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة خامة أخرى</span>
              </button>
            </div>

            <TextAreaField id="batch_notes" label="ملاحظات (اختياري)" value={notes} onChange={setNotes} />
            <ModalFormActions onCancel={() => setModalOpen(false)} isSaving={createMutation.isPending} saveLabel="حفظ التقفيل" />
          </form>
        </ModalDialog>
      ) : null}
    </div>
  )
}
