import { compareDecimal } from '../../../shared/utils/decimalCalc'
import { formatMoney } from '../../../shared/utils/formatters'

interface SalesTotalsSummaryProps {
  subtotal: string
  totalAmount: string
  remainingAmount: string
  hasCheque: boolean
  safeCheque: string
  remainingAfterCheque: string
}

export function SalesTotalsSummary({
  subtotal,
  totalAmount,
  remainingAmount,
  hasCheque,
  safeCheque,
  remainingAfterCheque,
}: SalesTotalsSummaryProps) {
  const showChequeBreakdown = hasCheque && compareDecimal(safeCheque, '0', 2) > 0

  return (
    <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm sm:grid-cols-3">
      <div>
        <p className="text-xs text-slate-500">إجمالي الأصناف</p>
        <p className="font-bold">
          <span className="num-ltr">{formatMoney(subtotal)}</span> جنيه
        </p>
      </div>
      <div>
        <p className="text-xs text-slate-500">صافي الفاتورة</p>
        <p className="font-bold text-[#1E3A5F]">
          <span className="num-ltr">{formatMoney(totalAmount)}</span> جنيه
        </p>
      </div>
      <div>
        <p className="text-xs text-slate-500">
          {showChequeBreakdown ? 'المتبقي على التاجر (شامل الشيك المعلق)' : 'المتبقي على التاجر'}
        </p>
        <p className="font-bold text-amber-800">
          <span className="num-ltr">{formatMoney(remainingAmount)}</span> جنيه
        </p>
        {showChequeBreakdown ? (
          <p className="text-[10.5px] text-slate-600">
            منه شيك آجل <span className="num-ltr font-semibold">{formatMoney(safeCheque)}</span> + باقي{' '}
            <span className="num-ltr font-semibold">{formatMoney(remainingAfterCheque)}</span> ج
          </p>
        ) : null}
      </div>
    </div>
  )
}
