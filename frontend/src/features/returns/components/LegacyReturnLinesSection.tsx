import { Plus, Trash2 } from 'lucide-react'
import { TextInputField } from '../../../shared/components/FormField'
import { SelectField } from '../../../shared/components/SelectField'
import { ItemSearchSelect } from '../../catalog/components/ItemSearchSelect'
import { ITEM_SHORT_UNIT_LABELS, type ItemUnit } from '../../catalog/types'
import type { ReturnType } from '../types'

export interface LegacyLineDraft {
  item_id: string
  item_label: string
  item_unit: ItemUnit | null
  quantity: string
  unit_price: string
  legacy_unit_cost: string
  condition: 'good' | 'damaged'
}

interface LegacyReturnLinesSectionProps {
  tab: ReturnType
  legacyReason: string
  onLegacyReasonChange: (val: string) => void
  lines: LegacyLineDraft[]
  onChangeLines: React.Dispatch<React.SetStateAction<LegacyLineDraft[]>>
  fieldErrors: Record<string, string>
  disabled?: boolean
}

export function LegacyReturnLinesSection({
  tab,
  legacyReason,
  onLegacyReasonChange,
  lines,
  onChangeLines,
  fieldErrors,
  disabled = false,
}: LegacyReturnLinesSectionProps) {
  return (
    <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/40 p-3">
      <TextInputField
        id="ret_legacy_reason"
        label="سبب المرتجع التاريخي ومرجعه الدفتري"
        compact
        value={legacyReason}
        onChange={onLegacyReasonChange}
        placeholder="مثال: مرتجع من فاتورة ورقية قديمة رقم 44 قبل تشغيل البرنامج"
        error={fieldErrors.legacy_reason}
      />
      {lines.map((line, idx) => (
        <div key={idx} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-4">
          <div className="col-span-2">
            <ItemSearchSelect
              id={`ret_leg_item_${idx}`}
              label={`الصنف #${idx + 1}`}
              itemType={tab === 'sales_return' ? 'finished' : undefined}
              excludeType={tab === 'purchase_return' ? 'finished' : undefined}
              selectedId={line.item_id}
              initialLabel={line.item_label}
              disabled={disabled}
              error={fieldErrors[`items.${idx}.item_id`]}
              onSelect={(nextId, item) =>
                onChangeLines((prev) =>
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
            error={fieldErrors[`items.${idx}.quantity`]}
            onChange={(v) => onChangeLines((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: v } : r)))}
          />
          <TextInputField
            id={`ret_leg_price_${idx}`}
            label="سعر المرتجع"
            compact
            inputMode="decimal"
            dir="auto"
            value={line.unit_price}
            error={fieldErrors[`items.${idx}.unit_price`]}
            onChange={(v) => onChangeLines((prev) => prev.map((r, i) => (i === idx ? { ...r, unit_price: v } : r)))}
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
                error={fieldErrors[`items.${idx}.legacy_unit_cost`]}
                onChange={(v) =>
                  onChangeLines((prev) => prev.map((r, i) => (i === idx ? { ...r, legacy_unit_cost: v } : r)))
                }
              />
              <SelectField
                id={`ret_leg_cond_${idx}`}
                label="الحالة"
                compact
                disabled={disabled}
                value={line.condition}
                error={fieldErrors[`items.${idx}.condition`]}
                onChange={(v) =>
                  onChangeLines((prev) =>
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
          {lines.length > 1 ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChangeLines((prev) => prev.filter((_, i) => i !== idx))}
              className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-red-700 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>حذف</span>
            </button>
          ) : null}
        </div>
      ))}
      <button
        type="button"
        disabled={disabled}
        onClick={() =>
          onChangeLines((prev) => [
            ...prev,
            { item_id: '', item_label: '', item_unit: null, quantity: '', unit_price: '', legacy_unit_cost: '', condition: 'good' },
          ])
        }
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-amber-400 bg-white px-3 text-xs font-semibold text-amber-900 disabled:opacity-50"
      >
        <Plus className="h-4 w-4" />
        <span>إضافة صنف تاريخي</span>
      </button>
    </div>
  )
}
