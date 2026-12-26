import { Trash2 } from 'lucide-react'
import { TextInputField } from '../../../shared/components/FormField'
import { SelectField } from '../../../shared/components/SelectField'
import { compareDecimal, divDecimal, mulDecimal } from '../../../shared/utils/decimalCalc'
import { isNonNegativeMoney, isWholePositiveQty } from '../../../shared/utils/validation'
import { ItemSearchSelect } from '../../catalog/components/ItemSearchSelect'
import { ITEM_SHORT_UNIT_LABELS, type CatalogItem } from '../../catalog/types'
import { parseExactDozenToPieces, type SalesLineState } from '../hooks/useSalesInvoiceForm'
import { STOCK_BUCKET_LABELS, type SalesStockBucket } from '../types'
import { DozenPiecesInput } from './DozenPiecesInput'

interface SalesLineEditorRowProps {
  idx: number
  line: SalesLineState
  canRemove: boolean
  disabled?: boolean
  errors: Record<string, string>
  onSelectItem: (itemId: string, item: CatalogItem | null) => void
  onUpdate: (updater: (prev: SalesLineState) => SalesLineState) => void
  onRemove: () => void
}

export function SalesLineEditorRow({
  idx,
  line,
  canRemove,
  disabled = false,
  errors,
  onSelectItem,
  onUpdate,
  onRemove,
}: SalesLineEditorRowProps) {
  const unitWord = line.item_unit ? ITEM_SHORT_UNIT_LABELS[line.item_unit] : 'وحدة'
  const isPieceInDozenMode = line.item_unit === 'piece' && line.price_mode === 'dozen'
  const parsedDozenPieces =
    isPieceInDozenMode && line.dozen_draft.trim() ? parseExactDozenToPieces(line.dozen_draft) : null

  return (
    <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-5">
      <div className="col-span-2">
        <ItemSearchSelect
          id={`sales_item_${idx}`}
          label={`الموديل #${idx + 1}`}
          itemType="finished"
          selectedId={line.item_id}
          initialLabel={line.item_label ?? ''}
          placeholder="ابحث باسم الموديل أو الكود..."
          disabled={disabled}
          error={errors[`items.${idx}.item_id`]}
          onSelect={onSelectItem}
        />
      </div>
      <SelectField
        id={`sales_bucket_${idx}`}
        label="الحالة"
        compact
        disabled={disabled}
        value={line.stock_bucket}
        error={errors[`items.${idx}.stock_bucket`]}
        onChange={(val) => onUpdate((l) => ({ ...l, stock_bucket: val as SalesStockBucket }))}
        options={[
          { value: 'normal', label: STOCK_BUCKET_LABELS.normal },
          { value: 'damaged', label: STOCK_BUCKET_LABELS.damaged },
        ]}
      />
      {isPieceInDozenMode ? (
        <TextInputField
          id={`sales_qty_${idx}`}
          label="الكمية (دستة — مثال 7.5)"
          compact
          inputMode="decimal"
          dir="auto"
          value={line.dozen_draft}
          placeholder="مثال: 7.5"
          error={errors[`items.${idx}.quantity`]}
          onChange={(val) => {
            const exactPcs = parseExactDozenToPieces(val)
            onUpdate((l) => ({
              ...l,
              dozen_draft: val,
              quantity: exactPcs !== null ? String(exactPcs) : '',
              total_pieces: exactPcs ?? undefined,
            }))
          }}
        />
      ) : (
        <TextInputField
          id={`sales_qty_${idx}`}
          label={`الكمية (${unitWord})`}
          compact
          inputMode="decimal"
          dir="auto"
          value={line.quantity}
          error={errors[`items.${idx}.quantity`] ?? errors[`items.${idx}.total_pieces`]}
          onChange={(val) => onUpdate((l) => ({ ...l, quantity: val, total_pieces: undefined }))}
        />
      )}
      <div className="flex items-end gap-1">
        <div className="flex-1">
          <TextInputField
            id={`sales_price_${idx}`}
            label={line.price_mode === 'dozen' ? 'سعر الدستة' : 'سعر القطعة'}
            compact
            inputMode="decimal"
            dir="auto"
            value={line.unit_price}
            error={errors[`items.${idx}.unit_price`]}
            onChange={(val) => onUpdate((l) => ({ ...l, unit_price: val }))}
          />
        </div>
        {canRemove ? (
          <button
            type="button"
            disabled={disabled}
            aria-label="حذف السطر"
            onClick={onRemove}
            className="flex min-h-11 min-w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-700 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {isPieceInDozenMode && line.dozen_draft.trim() !== '' ? (
        <p
          className={`col-span-2 text-xs font-semibold sm:col-span-5 ${
            parsedDozenPieces !== null ? 'text-[#1E3A5F]' : 'text-red-700'
          }`}
        >
          {parsedDozenPieces !== null
            ? `${line.dozen_draft} دستة = ${parsedDozenPieces} قطعة فعلية`
            : 'قيمة الدستة لا تعادل عدداً صحيحاً من القطع (استخدم مثل 7.5 أو حاسبة الدستة والقطعة)'}
        </p>
      ) : null}

      {line.item_unit === 'piece' ? (
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-5">
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() =>
                onUpdate((l) => {
                  if (l.price_mode === 'piece') return l
                  const nextPrice =
                    l.unit_price.trim() !== '' && isNonNegativeMoney(l.unit_price)
                      ? divDecimal(l.unit_price.trim(), '12', 2)
                      : l.default_sale_price && compareDecimal(l.default_sale_price, '0', 2) > 0
                        ? l.default_sale_price
                        : ''
                  return { ...l, price_mode: 'piece', dozen_draft: '', unit_price: nextPrice }
                })
              }
              className={`rounded-md px-2.5 py-1 transition-colors ${
                line.price_mode === 'piece' ? 'bg-[#1E3A5F] text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              بيع وتسعير بالقطعة
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdate((l) => {
                  if (l.price_mode === 'dozen') return l
                  const nextPrice =
                    l.unit_price.trim() !== '' && isNonNegativeMoney(l.unit_price)
                      ? mulDecimal(l.unit_price.trim(), '12', 2)
                      : l.default_sale_price && compareDecimal(l.default_sale_price, '0', 2) > 0
                        ? mulDecimal(l.default_sale_price, '12', 2)
                        : ''
                  const dozenHint =
                    l.quantity && isWholePositiveQty(l.quantity)
                      ? divDecimal(l.quantity, '12', 3).replace(/\.?0+$/, '')
                      : ''
                  return { ...l, price_mode: 'dozen', dozen_draft: dozenHint, unit_price: nextPrice }
                })
              }
              className={`rounded-md px-2.5 py-1 transition-colors ${
                line.price_mode === 'dozen' ? 'bg-[#1E3A5F] text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              بيع وتسعير بالدستة
            </button>
          </div>
          <DozenPiecesInput
            lineIndex={idx}
            quantity={line.quantity}
            targetUnit="piece"
            piecesPerUnit={12}
            onChangeQuantity={(nextQty, totalPieces) =>
              onUpdate((l) => {
                const draft =
                  l.price_mode === 'dozen' && totalPieces && totalPieces > 0
                    ? divDecimal(String(totalPieces), '12', 3).replace(/\.?0+$/, '')
                    : l.dozen_draft
                return { ...l, quantity: nextQty, total_pieces: totalPieces, dozen_draft: draft }
              })
            }
          />
        </div>
      ) : line.item_unit === 'dozen' ? (
        <DozenPiecesInput
          lineIndex={idx}
          quantity={line.quantity}
          targetUnit="dozen"
          piecesPerUnit={line.pieces_per_unit || 12}
          onChangeQuantity={(nextQty, totalPieces) =>
            onUpdate((l) => ({ ...l, quantity: nextQty, total_pieces: totalPieces }))
          }
        />
      ) : null}
    </div>
  )
}
