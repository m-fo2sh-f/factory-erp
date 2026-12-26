import { Trash2 } from 'lucide-react'
import { TextInputField } from '../../../shared/components/FormField'
import { SelectField } from '../../../shared/components/SelectField'
import { compareDecimal } from '../../../shared/utils/decimalCalc'
import { formatMoney, formatQty } from '../../../shared/utils/formatters'
import { ITEM_SHORT_UNIT_LABELS, type CatalogItem } from '../../catalog/types'
import { computeLinePreview, type PurchaseFormLine } from '../utils/purchaseCalculations'

interface PurchaseLineEditorProps {
  index: number
  line: PurchaseFormLine
  items: CatalogItem[]
  canRemove: boolean
  onSelectItem: (itemId: string) => void
  onChange: (patch: Partial<PurchaseFormLine>) => void
  onRemove: () => void
}

export function PurchaseLineEditor({
  index,
  line,
  items,
  canRemove,
  onSelectItem,
  onChange,
  onRemove,
}: PurchaseLineEditorProps) {
  const rowNum = index + 1
  const selectedItem = items.find((item) => String(item.id) === line.item_id)
  const unitWord = selectedItem ? ITEM_SHORT_UNIT_LABELS[selectedItem.unit] : 'وحدة'
  const isFabric = selectedItem?.type === 'fabric'
  const supportsWeightDeduction = selectedItem
    ? selectedItem.type === 'fabric' || selectedItem.unit === 'kg'
    : false
  const preview = computeLinePreview(line)
  const hasInvalidTare =
    supportsWeightDeduction &&
    line.gross_quantity.trim() !== '' &&
    line.tare_weight.trim() !== '' &&
    compareDecimal(line.tare_weight, line.gross_quantity, 3) >= 0

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1">
          <SelectField
            id={`purchase_item_${index}`}
            label={`الصنف #${rowNum}`}
            ariaLabel={`صنف السطر ${rowNum}`}
            compact
            value={line.item_id}
            onChange={onSelectItem}
            options={[
              { value: '', label: 'اختر القماش أو المستلزم...' },
              ...items.map((item) => ({
                value: String(item.id),
                label: `${item.name} (${ITEM_SHORT_UNIT_LABELS[item.unit]})`,
              })),
            ]}
          />
        </div>

        {canRemove ? (
          <button
            type="button"
            aria-label={`حذف السطر ${rowNum}`}
            onClick={onRemove}
            className="mt-5 flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {isFabric ? (
          <TextInputField
            id={`purchase_rolls_${index}`}
            label="عدد الأتواب"
            compact
            value={line.rolls_count}
            onChange={(val) => onChange({ rolls_count: val })}
            dir="auto"
            inputMode="numeric"
            placeholder="اختياري"
          />
        ) : null}

        <TextInputField
          id={`purchase_gross_${index}`}
          label={supportsWeightDeduction ? `الوزن القائم (${unitWord})` : `الكمية (${unitWord})`}
          ariaLabel={`الوزن القائم ${rowNum}`}
          compact
          value={line.gross_quantity}
          onChange={(val) => onChange({ gross_quantity: val })}
          dir="auto"
          inputMode="decimal"
          placeholder="0"
        />

        {supportsWeightDeduction ? (
          <TextInputField
            id={`purchase_tare_${index}`}
            label="خصم الغلاف (كيلو)"
            ariaLabel={`وزن الغلاف ${rowNum}`}
            compact
            value={line.tare_weight}
            onChange={(val) => onChange({ tare_weight: val })}
            dir="auto"
            inputMode="decimal"
            placeholder="0"
          />
        ) : null}

        <TextInputField
          id={`purchase_price_${index}`}
          label={`السعر (${unitWord})`}
          ariaLabel={`سعر السطر ${rowNum}`}
          compact
          value={line.unit_price}
          onChange={(val) => onChange({ unit_price: val })}
          dir="auto"
          inputMode="decimal"
          placeholder="0.00"
        />

        <div className="col-span-2 sm:col-span-4 sm:max-w-xs">
          <TextInputField
            id={`purchase_custom_sub_${index}`}
            label="إجمالي يدوي (لتقريب المورد - اختياري)"
            ariaLabel={`إجمالي يدوي ${rowNum}`}
            compact
            value={line.custom_subtotal}
            onChange={(val) => onChange({ custom_subtotal: val })}
            dir="auto"
            inputMode="decimal"
            placeholder={preview.autoSubtotal}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-xs">
        <span className={hasInvalidTare ? 'font-semibold text-red-700' : 'text-slate-600'}>
          {hasInvalidTare ? (
            'خصم الغلاف يجب أن يكون أقل من الوزن القائم'
          ) : (
            <>
              {supportsWeightDeduction ? 'الصافي الداخل للمخزن:' : 'الكمية الداخلة للمخزن:'}{' '}
              <strong className="num-ltr text-slate-900">{formatQty(preview.netQty)}</strong> {unitWord}
            </>
          )}
        </span>
        <span className="text-slate-700">
          إجمالي السطر:{' '}
          <strong className="num-ltr text-slate-900">{formatMoney(preview.effectiveSubtotal)}</strong> جنيه
        </span>
      </div>
      {selectedItem && line.unit_price.trim() !== '' && Number(selectedItem.default_cost_price) > 0 ? (() => {
        const refPrice = Number(selectedItem.default_cost_price)
        const enteredPrice = Number(line.unit_price)
        if (!Number.isFinite(enteredPrice) || enteredPrice <= 0) return null
        const diffPct = Math.abs((enteredPrice - refPrice) / refPrice) * 100
        if (diffPct >= 5) {
          return (
            <p className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
              تنبيه تغيّر سعر: السعر المرجعي بالمخزن {formatMoney(selectedItem.default_cost_price)} ج — تأكد من مطابقة سعر فاتورة المورد.
            </p>
          )
        }
        return null
      })() : null}
    </div>
  )
}
