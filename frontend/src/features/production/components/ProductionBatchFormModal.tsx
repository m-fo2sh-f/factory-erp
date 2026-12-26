import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { createIdempotencyKey, extractApiErrorMessage, extractApiFieldErrors } from '../../../shared/api/client'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { mulDecimal } from '../../../shared/utils/decimalCalc'
import { formatQtyForUnit } from '../../../shared/utils/dozenDisplay'
import { focusFirstFieldError } from '../../../shared/utils/focusFirstError'
import { formatQty } from '../../../shared/utils/formatters'
import { isNonNegativeQty, isPositiveQty, normalizeDigitsToAscii } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { ItemSearchSelect } from '../../catalog/components/ItemSearchSelect'
import { ITEM_SHORT_UNIT_LABELS, type CatalogItem } from '../../catalog/types'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import { createProductionBatchRequest } from '../api/productionApi'

interface MaterialRow {
  item_id: string
  item_label: string
  item_type?: CatalogItem['type']
  quantity_used: string
}

function resolveBatchErrorId(key: string): string | null {
  if (key === 'finished_item_id') return 'batch_finished'
  if (key === 'produced_quantity') return 'batch_qty'
  if (key === 'waste_kg') return 'batch_waste'
  if (key === 'batch_date') return 'batch_date'
  const m = /^materials\.(\d+)\.(\w+)$/.exec(key)
  if (!m) return null
  const [, idx, field] = m
  return field === 'item_id' ? `mat_item_${idx}` : `mat_qty_${idx}`
}

interface ProductionBatchFormModalProps {
  onClose: () => void
  onSaved: (batchCode: string) => void
}

export function ProductionBatchFormModal({ onClose, onSaved }: ProductionBatchFormModalProps) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null)
  const [finishedItem, setFinishedItem] = useState<CatalogItem | null>(null)
  const [finishedItemId, setFinishedItemId] = useState('')
  const [producedQty, setProducedQty] = useState('')
  const [batchDozens, setBatchDozens] = useState('')
  const [batchLoosePieces, setBatchLoosePieces] = useState('')
  const [wasteKg, setWasteKg] = useState('')
  const [batchDate, setBatchDate] = useState(todayIso())
  const [notes, setNotes] = useState('')
  const [materials, setMaterials] = useState<MaterialRow[]>([{ item_id: '', item_label: '', quantity_used: '' }])
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const createMutation = useMutation({
    mutationFn: () => {
      const payload = {
        finished_item_id: Number(finishedItemId),
        produced_quantity: producedQty.trim(),
        waste_kg: wasteKg.trim() || '0.000',
        batch_date: batchDate,
        notes: notes.trim() || null,
        materials: materials.map((m) => ({
          item_id: Number(m.item_id),
          quantity_used: m.quantity_used.trim(),
        })),
      }
      const sig = JSON.stringify(payload)
      const key = submitKeyRef.current?.sig === sig ? submitKeyRef.current.key : createIdempotencyKey()
      submitKeyRef.current = { sig, key }
      return createProductionBatchRequest(payload, key)
    },
    onSuccess: async (saved) => {
      submitKeyRef.current = null
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['production-batches', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
      ])
      onSaved(saved.batch_code)
    },
    onError: (err) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) submitKeyRef.current = null
      const extracted = extractApiFieldErrors(err)
      setFieldErrors(extracted)
      if (Object.keys(extracted).length > 0) focusFirstFieldError(extracted, resolveBatchErrorId)
      setFormError(extractApiErrorMessage(err, 'تعذر حفظ تقفيل الشيفت'))
    },
  })

  const prefillPackaging = (model: CatalogItem | null, nextQty: string) => {
    if (!model || !model.packaging_defaults?.length || !isPositiveQty(nextQty)) return
    const totalPieces = mulDecimal(nextQty, String(model.pieces_per_unit), 3)
    const pkgRows: MaterialRow[] = model.packaging_defaults.map((pkg) => ({
      item_id: String(pkg.supply_item_id),
      item_label: pkg.supply_item_name
        ? `${pkg.supply_item_name}${pkg.supply_item_unit ? ` (${ITEM_SHORT_UNIT_LABELS[pkg.supply_item_unit]})` : ''}`
        : `مستلزم #${pkg.supply_item_id}`,
      item_type: 'supply',
      quantity_used: formatQty(mulDecimal(totalPieces, pkg.qty_per_piece, 3)).replace(/,/g, ''),
    }))
    setMaterials((prev) => {
      const fabricsOnly = prev.filter((row) => row.item_type === 'fabric' || (!row.item_id && prev.length === 1))
      const filteredBase = fabricsOnly.filter((row) => row.item_id !== '')
      return [...filteredBase, ...pkgRows]
    })
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setFieldErrors({})
    const errs: Record<string, string> = {}
    if (!finishedItemId) errs.finished_item_id = 'يرجى اختيار الموديل التام'
    if (!isPositiveQty(producedQty)) errs.produced_quantity = 'الكمية المنتجة يجب أن تكون أكبر من صفر'
    if (wasteKg.trim() !== '' && !isNonNegativeQty(wasteKg)) errs.waste_kg = 'كمية الهالك غير صالحة'
    materials.forEach((m, idx) => {
      if (!m.item_id) errs[`materials.${idx}.item_id`] = `يرجى اختيار الخامة أو المستلزم في السطر رقم ${idx + 1}`
      if (!isPositiveQty(m.quantity_used)) errs[`materials.${idx}.quantity_used`] = `الكمية المسحوبة غير صالحة في السطر رقم ${idx + 1}`
    })
    const first = Object.values(errs)[0]
    if (first) {
      setFieldErrors(errs)
      setFormError(first)
      focusFirstFieldError(errs, resolveBatchErrorId)
      return
    }
    createMutation.mutate()
  }

  const hasUnsavedChanges = Boolean(
    finishedItemId || producedQty.trim() || wasteKg.trim() || notes.trim() || materials.some((m) => m.item_id || m.quantity_used.trim()),
  )

  return (
    <ModalDialog
      title="تسجيل تقفيل شيفت"
      description="كل المنتجات التامة تُخزن بالقطعة — ويمكنك الإدخال بالقطعة مباشرة أو بالدستة والقطعة وتُخصم الخامات تلقائياً."
      maxWidthClass="max-w-2xl"
      hasUnsavedChanges={hasUnsavedChanges}
      isSaving={createMutation.isPending}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError ? <AlertBanner variant="error" message={formError} /> : null}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ItemSearchSelect
            id="batch_finished"
            label="الموديل التام"
            itemType="finished"
            compact={false}
            selectedId={finishedItemId}
            initialLabel={finishedItem ? `${finishedItem.name} (${ITEM_SHORT_UNIT_LABELS[finishedItem.unit]})` : ''}
            disabled={createMutation.isPending}
            error={fieldErrors.finished_item_id}
            onSelect={(val, item) => {
              setFinishedItemId(val)
              setFinishedItem(item)
              prefillPackaging(item, producedQty)
            }}
          />
          <TextInputField id="batch_date" label="تاريخ الشيفت" type="date" dir="ltr" value={batchDate} onChange={setBatchDate} error={fieldErrors.batch_date} />
          <TextInputField
            id="batch_qty"
            label="الكمية المنتجة (قطعة)"
            inputMode="decimal"
            dir="auto"
            value={producedQty}
            error={fieldErrors.produced_quantity}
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
            error={fieldErrors.waste_kg}
            onChange={setWasteKg}
            placeholder="0"
          />
        </div>

        {finishedItem?.unit === 'piece' ? (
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
                  const d = normalizeDigitsToAscii(e.target.value).replace(/\D/g, '')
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
                  const p = normalizeDigitsToAscii(e.target.value).replace(/\D/g, '')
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
            {finishedItem && isPositiveQty(producedQty) ? (
              <button
                type="button"
                onClick={() => prefillPackaging(finishedItem, producedQty)}
                className="text-xs font-semibold text-[#1E3A5F] hover:underline"
              >
                حساب التغليف التلقائي
              </button>
            ) : null}
          </div>
          {materials.map((row, idx) => (
            <div key={idx} className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="flex-1">
                <ItemSearchSelect
                  id={`mat_item_${idx}`}
                  label={`الخامة #${idx + 1}`}
                  excludeType="finished"
                  selectedId={row.item_id}
                  initialLabel={row.item_label}
                  disabled={createMutation.isPending}
                  error={fieldErrors[`materials.${idx}.item_id`]}
                  onSelect={(val, item) =>
                    setMaterials((prev) =>
                      prev.map((r, i) =>
                        i === idx
                          ? {
                              ...r,
                              item_id: val,
                              item_label: item ? `${item.name} (${ITEM_SHORT_UNIT_LABELS[item.unit]})` : '',
                              item_type: item?.type,
                            }
                          : r,
                      ),
                    )
                  }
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
                  error={fieldErrors[`materials.${idx}.quantity_used`]}
                  onChange={(val) =>
                    setMaterials((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity_used: val } : r)))
                  }
                />
              </div>
              {materials.length > 1 ? (
                <button
                  type="button"
                  disabled={createMutation.isPending}
                  aria-label="حذف السطر"
                  onClick={() => setMaterials((prev) => prev.filter((_, i) => i !== idx))}
                  className="mt-5 flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-700"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          ))}
          <button
            type="button"
            onClick={() => setMaterials((prev) => [...prev, { item_id: '', item_label: '', quantity_used: '' }])}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-700"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة خامة أخرى</span>
          </button>
        </div>

        <TextAreaField id="batch_notes" label="ملاحظات (اختياري)" value={notes} onChange={setNotes} />
        <ModalFormActions onCancel={onClose} isSaving={createMutation.isPending} saveLabel="حفظ التقفيل" />
      </form>
    </ModalDialog>
  )
}
