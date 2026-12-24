import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { FilterTabs } from '../../../shared/components/FilterTabs'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { formatQtyForUnit } from '../../../shared/utils/dozenDisplay'
import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'
import { useAuth } from '../../auth/hooks/useAuth'
import { fetchItemMovements } from '../../production/api/productionApi'
import { MOVEMENT_REFERENCE_LABELS } from '../../production/types'
import { ITEM_SHORT_UNIT_LABELS, type CatalogItem } from '../types'

interface ItemMovementsModalProps {
  item: CatalogItem
  onClose: () => void
}

export function ItemMovementsModal({ item, onClose }: ItemMovementsModalProps) {
  const { factoryKey } = useAuth()
  const [bucket, setBucket] = useState<'normal' | 'damaged'>('normal')
  const unitWord = ITEM_SHORT_UNIT_LABELS[item.unit]

  const query = useQuery({
    queryKey: ['items', factoryKey, 'movements', item.id, bucket],
    queryFn: ({ signal }) => fetchItemMovements(item.id, bucket, signal),
    enabled: Boolean(factoryKey),
  })

  const movements = query.data?.data ?? []

  return (
    <ModalDialog
      title={`كارت حركة الصنف: ${item.name}`}
      description={
        bucket === 'normal'
          ? `الرصيد السليم الحالي: ${formatQtyForUnit(item.current_stock, item.unit, unitWord, item.pieces_per_unit, item.type === 'finished')}`
          : `رصيد التوالف / الفرز التاني: ${formatQtyForUnit(item.damaged_stock, item.unit, unitWord, item.pieces_per_unit, item.type === 'finished')}`
      }
      maxWidthClass="max-w-2xl"
      onClose={onClose}
    >
      <div className="space-y-3">
        <FilterTabs
          ariaLabel="نوع المخزن"
          active={bucket}
          onChange={setBucket}
          options={[
            { value: 'normal', label: 'المخزن السليم' },
            { value: 'damaged', label: 'التوالف / الفرز التاني' },
          ]}
        />

        {query.isLoading ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600">
            جاري تحميل كارت حركة الصنف...
          </div>
        ) : query.isError ? (
          <AlertBanner variant="error" message="تعذر تحميل كارت حركة الصنف من الكمبيوتر الرئيسي" />
        ) : movements.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
            لا توجد حركات مسجلة في هذا المخزن حتى الآن.
          </div>
        ) : (
          <div className="space-y-2">
            {movements.map((mv) => {
              const isIn = mv.direction === 'in'
              return (
                <div
                  key={mv.id}
                  className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-bold text-slate-900">
                      {MOVEMENT_REFERENCE_LABELS[mv.reference_type] ?? mv.notes ?? 'حركة مخزن'}
                    </p>
                    <p className="text-slate-500">
                      {mv.created_at ? (
                        <span className="num-ltr">{formatArabicDate(mv.created_at)}</span>
                      ) : null}
                      {mv.notes ? ` • ${mv.notes}` : ''}
                    </p>
                  </div>
                  <div className="text-right sm:text-left">
                    <p className={`text-sm font-bold ${isIn ? 'text-emerald-800' : 'text-amber-800'}`}>
                      {isIn ? '+' : '−'}{' '}
                      {formatQtyForUnit(mv.quantity, item.unit, unitWord, item.pieces_per_unit, item.type === 'finished')}
                    </p>
                    <p className="text-slate-600">
                      الرصيد بعدها:{' '}
                      <span className="font-semibold">
                        {formatQtyForUnit(mv.stock_after, item.unit, unitWord, item.pieces_per_unit, item.type === 'finished')}
                      </span>{' '}
                      • تكلفة: <span className="num-ltr">{formatMoney(mv.unit_cost)}</span> جنيه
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
