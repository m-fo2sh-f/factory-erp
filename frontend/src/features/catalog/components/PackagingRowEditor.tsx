import { Trash2 } from 'lucide-react'
import type { PackagingRow, PackagingSupplyOption } from '../hooks/usePackagingDefaultsForm'

interface PackagingRowEditorProps {
  index: number
  row: PackagingRow
  options: PackagingSupplyOption[]
  onChange: (patch: Partial<PackagingRow>) => void
  onRemove: () => void
}

export function PackagingRowEditor({
  index,
  row,
  options,
  onChange,
  onRemove,
}: PackagingRowEditorProps) {
  const selectId = `packaging_supply_${index}`
  const qtyId = `packaging_qty_${index}`

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-end">
      <div className="flex-1 space-y-1">
        <label htmlFor={selectId} className="block text-xs font-semibold text-slate-700">
          صنف التغليف / المستلزم
        </label>
        <select
          id={selectId}
          aria-label={`صنف التغليف ${index + 1}`}
          value={row.supply_item_id}
          onChange={(e) => onChange({ supply_item_id: e.target.value })}
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#1E3A5F]"
        >
          <option value="">اختر الصنف...</option>
          {options.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="w-full space-y-1 sm:w-32">
        <label htmlFor={qtyId} className="block text-xs font-semibold text-slate-700">
          الكمية للقطعة
        </label>
        <input
          id={qtyId}
          type="text"
          dir="auto"
          inputMode="decimal"
          aria-label={`الكمية للقطعة ${index + 1}`}
          value={row.qty_per_piece}
          onChange={(e) => onChange({ qty_per_piece: e.target.value })}
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-right text-sm outline-none focus:border-[#1E3A5F]"
        />
      </div>

      <button
        type="button"
        aria-label="حذف السطر"
        onClick={onRemove}
        className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  )
}
