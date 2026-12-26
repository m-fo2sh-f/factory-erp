import { Trash2 } from 'lucide-react'
import { TextInputField } from '../../../shared/components/FormField'
import type { PackagingRow } from '../hooks/usePackagingDefaultsForm'
import { ITEM_SHORT_UNIT_LABELS } from '../types'
import { ItemSearchSelect } from './ItemSearchSelect'

interface PackagingRowEditorProps {
  index: number
  row: PackagingRow
  disabled?: boolean
  errors: Record<string, string>
  onChange: (patch: Partial<PackagingRow>) => void
  onRemove: () => void
}

export function PackagingRowEditor({
  index,
  row,
  disabled = false,
  errors,
  onChange,
  onRemove,
}: PackagingRowEditorProps) {
  const selectId = `packaging_supply_${index}`
  const qtyId = `packaging_qty_${index}`

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-start">
      <div className="flex-1">
        <ItemSearchSelect
          id={selectId}
          label="صنف التغليف / المستلزم"
          ariaLabel={`صنف التغليف ${index + 1}`}
          itemType="supply"
          selectedId={row.supply_item_id}
          initialLabel={row.supply_item_label}
          placeholder="ابحث باسم الكيس أو البوستر..."
          disabled={disabled}
          error={errors[`items.${index}.supply_item_id`]}
          onSelect={(id, item) =>
            onChange({
              supply_item_id: id,
              supply_item_label: item ? `${item.name} (${ITEM_SHORT_UNIT_LABELS[item.unit]})` : '',
            })
          }
        />
      </div>

      <div className="w-full sm:w-32">
        <TextInputField
          id={qtyId}
          label="الكمية للقطعة"
          ariaLabel={`الكمية للقطعة ${index + 1}`}
          compact
          dir="auto"
          inputMode="decimal"
          value={row.qty_per_piece}
          error={errors[`items.${index}.qty_per_piece`]}
          onChange={(val) => onChange({ qty_per_piece: val })}
        />
      </div>

      <button
        type="button"
        disabled={disabled}
        aria-label="حذف السطر"
        onClick={onRemove}
        className="mt-5 flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  )
}
