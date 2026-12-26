import { AlertTriangle, Box, History, Layers, Pencil } from 'lucide-react'
import { formatQtyForUnit } from '../../../shared/utils/dozenDisplay'
import { formatMoney, formatQty } from '../../../shared/utils/formatters'
import { isZeroDecimalString } from '../../../shared/utils/validation'
import {
  ITEM_SHORT_UNIT_LABELS,
  ITEM_TYPE_LABELS,
  ITEM_UNIT_LABELS,
  type CatalogItem,
} from '../types'

interface ItemTableProps {
  items: CatalogItem[]
  onEdit: (item: CatalogItem) => void
  onConfigurePackaging: (item: CatalogItem) => void
  onViewLots: (item: CatalogItem) => void
  onViewMovements: (item: CatalogItem) => void
}

function renderStockQty(item: CatalogItem, unitWord: string) {
  if (item.type === 'finished') {
    const formatted = formatQtyForUnit(
      item.current_stock,
      item.unit,
      unitWord,
      item.pieces_per_unit,
      true,
    )
    const spaceIdx = formatted.indexOf(' ')
    if (spaceIdx > 0) {
      return (
        <>
          <span className="num-ltr font-bold text-slate-900">{formatted.slice(0, spaceIdx)}</span>{' '}
          <span className="text-xs font-medium text-slate-600">{formatted.slice(spaceIdx + 1)}</span>
        </>
      )
    }
    return <span className="text-xs font-medium text-slate-600">{formatted}</span>
  }

  return (
    <>
      <span className="num-ltr font-bold text-slate-900">{formatQty(item.current_stock)}</span>{' '}
      <span className="text-xs font-medium text-slate-600">{unitWord}</span>
    </>
  )
}

export function ItemTable({
  items,
  onEdit,
  onConfigurePackaging,
  onViewLots,
  onViewMovements,
}: ItemTableProps) {
  return (
    <div className="space-y-3">
      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {items.map((item) => {
          const hasDamaged = !isZeroDecimalString(item.damaged_stock)
          const packagingCount = item.packaging_defaults?.length ?? 0
          const unitWord = ITEM_SHORT_UNIT_LABELS[item.unit]

          return (
            <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">{item.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {ITEM_TYPE_LABELS[item.type]} • {ITEM_UNIT_LABELS[item.unit]}
                  </p>
                </div>
                {item.is_low_stock ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                    <AlertTriangle className="h-3 w-3" />
                    <span>نواقص</span>
                  </span>
                ) : !item.is_active ? (
                  <span className="shrink-0 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                    موقوف
                  </span>
                ) : null}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs">
                <div>
                  <span className="text-slate-500">الرصيد الحالي:</span>
                  <p className="text-sm text-slate-900">{renderStockQty(item, unitWord)}</p>
                  {hasDamaged ? (
                    <p className="text-[11px] text-amber-800">
                      توالف:{' '}
                      <span className="font-semibold">
                        {formatQtyForUnit(item.damaged_stock, item.unit, unitWord, item.pieces_per_unit, item.type === 'finished')}
                      </span>
                    </p>
                  ) : null}
                </div>
                <div className="text-left">
                  {(() => {
                    const realCost =
                      item.weighted_avg_cost ?? item.latest_lot_cost ?? item.default_cost_price
                    const showSale = item.type === 'finished' && item.default_sale_price
                    return (
                      <>
                        <span className="text-slate-500">
                          {showSale
                            ? 'سعر البيع:'
                            : item.weighted_avg_cost
                              ? 'متوسط التكلفة:'
                              : item.latest_lot_cost
                                ? 'آخر تكلفة:'
                                : item.type === 'finished'
                                  ? 'تكلفة تقديرية:'
                                  : 'سعر الشراء:'}
                        </span>
                        <p className="text-sm font-bold text-slate-900">
                          <span className="num-ltr">
                            {formatMoney(showSale ? (item.default_sale_price ?? realCost) : realCost)}
                          </span>{' '}
                          جنيه / {unitWord}
                        </p>
                      </>
                    )
                  })()}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => onViewLots(item)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>التوريدات</span>
                </button>
                <button
                  type="button"
                  onClick={() => onViewMovements(item)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <History className="h-3.5 w-3.5" />
                  <span>الحركة</span>
                </button>
                {item.type === 'finished' ? (
                  <button
                    type="button"
                    onClick={() => onConfigurePackaging(item)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <Box className="h-3.5 w-3.5" />
                    <span>التغليف{packagingCount > 0 ? ` (${packagingCount})` : ''}</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onEdit(item)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>تعديل</span>
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
              <tr>
                <th className="px-4 py-3">الصنف</th>
                <th className="px-4 py-3">النوع والوحدة</th>
                <th className="px-4 py-3">الرصيد الحالي</th>
                <th className="px-4 py-3">الأسعار الافتراضية</th>
                <th className="px-4 py-3 text-left">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => {
                const hasDamaged = !isZeroDecimalString(item.damaged_stock)
                const packagingCount = item.packaging_defaults?.length ?? 0
                const unitWord = ITEM_SHORT_UNIT_LABELS[item.unit]

                return (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{item.name}</span>
                        {!item.is_active ? (
                          <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                            موقوف
                          </span>
                        ) : null}
                      </div>
                      {item.description ? (
                        <p className="mt-0.5 text-xs text-slate-500">{item.description}</p>
                      ) : null}
                    </td>

                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p className="font-semibold">{ITEM_TYPE_LABELS[item.type]}</p>
                      <p className="text-slate-500">{ITEM_UNIT_LABELS[item.unit]}</p>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex flex-wrap items-baseline gap-1">
                          {renderStockQty(item, unitWord)}
                        </span>
                        {item.is_low_stock ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            <AlertTriangle className="h-3 w-3" />
                            <span>قارب على النفاد</span>
                          </span>
                        ) : null}
                      </div>
                      {hasDamaged ? (
                        <p className="mt-0.5 text-[11px] text-amber-800">
                          توالف / فرز تاني:{' '}
                          <span className="font-semibold">
                            {formatQtyForUnit(item.damaged_stock, item.unit, unitWord, item.pieces_per_unit, item.type === 'finished')}
                          </span>
                        </p>
                      ) : !isZeroDecimalString(item.min_stock) ? (
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          حد التنبيه:{' '}
                          {formatQtyForUnit(item.min_stock, item.unit, unitWord, item.pieces_per_unit, item.type === 'finished')}
                        </p>
                      ) : null}
                    </td>

                    <td className="px-4 py-3 text-xs text-slate-700">
                      {(() => {
                        const hasDefaultCost = !isZeroDecimalString(item.default_cost_price)
                        const realCost =
                          item.weighted_avg_cost ?? item.latest_lot_cost ?? (hasDefaultCost ? item.default_cost_price : null)
                        const costLabel = item.weighted_avg_cost
                          ? 'متوسط التكلفة:'
                          : item.latest_lot_cost
                            ? 'آخر تكلفة:'
                            : item.type === 'finished'
                              ? 'تكلفة:'
                              : 'شراء:'
                        return (
                          <p>
                            {costLabel}{' '}
                            <span className="num-ltr font-semibold">
                              {realCost ? formatMoney(realCost) : formatMoney(item.default_cost_price)}
                            </span>{' '}
                            جنيه / {unitWord}
                          </p>
                        )
                      })()}
                      {item.type === 'finished' && item.default_sale_price ? (
                        <p className="text-slate-600">
                          بيع:{' '}
                          <span className="num-ltr font-semibold">
                            {formatMoney(item.default_sale_price)}
                          </span>{' '}
                          جنيه / {unitWord}
                        </p>
                      ) : null}
                    </td>

                    <td className="px-4 py-3 text-left">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onViewLots(item)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Layers className="h-3.5 w-3.5" />
                          <span>التوريدات</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewMovements(item)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <History className="h-3.5 w-3.5" />
                          <span>الحركة</span>
                        </button>
                        {item.type === 'finished' ? (
                          <button
                            type="button"
                            onClick={() => onConfigurePackaging(item)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                          >
                            <Box className="h-3.5 w-3.5" />
                            <span>
                              التغليف{packagingCount > 0 ? ` (${packagingCount})` : ''}
                            </span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onEdit(item)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>تعديل</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
