import { AlertBanner } from '../../../shared/components/AlertBanner'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { formatQtyForUnit } from '../../../shared/utils/dozenDisplay'
import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'
import { useItemDetailQuery } from '../hooks/useItemDetailQuery'
import { ITEM_SHORT_UNIT_LABELS, STOCK_LOT_SOURCE_LABELS, type CatalogItem } from '../types'

interface ItemLotsModalProps {
  item: CatalogItem
  onClose: () => void
}

export function ItemLotsModal({ item, onClose }: ItemLotsModalProps) {
  const unitWord = ITEM_SHORT_UNIT_LABELS[item.unit]
  const query = useItemDetailQuery(item.id)
  const lots = query.data?.stock_lots ?? []

  return (
    <ModalDialog
      title={`مصادر ودفعات: ${item.name}`}
      description={`الرصيد السليم الحالي بالمخزن: ${formatQtyForUnit(item.current_stock, item.unit, unitWord, item.pieces_per_unit, item.type === 'finished')}`}
      maxWidthClass="max-w-2xl"
      onClose={onClose}
    >
      <div className="space-y-3">
        {query.isLoading ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600">
            جاري تحميل تفاصيل التوريدات والدفعات...
          </div>
        ) : query.isError ? (
          <AlertBanner variant="error" message="تعذر تحميل تفاصيل التوريدات من الكمبيوتر الرئيسي للمصنع" />
        ) : lots.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
            لا توجد دفعات متبقية حالياً لهذا الصنف في المخزن.
          </div>
        ) : (
          <div className="space-y-2.5">
            {lots.map((lot) => {
              const sourceLabel = STOCK_LOT_SOURCE_LABELS[lot.source_type]

              return (
                <div
                  key={lot.id}
                  className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-bold text-slate-900">
                      {lot.supplier_name ?? sourceLabel}
                    </p>
                    <p className="text-slate-600">
                      {lot.supplier_name ? `${sourceLabel} • ` : null}
                      <span className="num-ltr">{formatArabicDate(lot.received_date)}</span>
                      {lot.rolls_count ? (
                        <>
                          {' '}
                          • <span className="num-ltr">{lot.rolls_count}</span> توب
                        </>
                      ) : null}
                    </p>
                  </div>

                  <div className="text-right sm:text-left">
                    <p className="text-sm font-bold text-[#1E3A5F]">
                      متبقي: {formatQtyForUnit(lot.remaining_qty, item.unit, unitWord, item.pieces_per_unit, item.type === 'finished')}
                    </p>
                    <p className="text-slate-600">
                      من أصل {formatQtyForUnit(lot.initial_qty, item.unit, unitWord, item.pieces_per_unit, item.type === 'finished')} • بسعر{' '}
                      <span className="num-ltr font-semibold">{formatMoney(lot.unit_cost)}</span> جنيه/{unitWord}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div className="flex justify-end border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4A]"
          >
            إغلاق
          </button>
        </div>
      </div>
    </ModalDialog>
  )
}
