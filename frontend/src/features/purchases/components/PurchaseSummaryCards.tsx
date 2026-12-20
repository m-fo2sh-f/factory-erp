import { formatMoney } from '../../../shared/utils/formatters'
import type { PurchaseInvoicesSummary } from '../types'

interface PurchaseSummaryCardsProps {
  summary: PurchaseInvoicesSummary | undefined
}

export function PurchaseSummaryCards({ summary }: PurchaseSummaryCardsProps) {
  return (
    <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-xs font-medium text-slate-600">إجمالي فواتير الشراء المعتمدة</p>
        <p className="mt-1 text-xl font-bold text-slate-900">
          <span className="num-ltr">{formatMoney(summary?.total_posted_amount ?? '0.00')}</span>{' '}
          <span className="text-xs font-medium text-slate-500">جنيه</span>
        </p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-xs font-medium text-slate-600">عدد الفواتير</p>
        <p className="mt-1 text-sm font-bold text-slate-900">
          معتمدة: <span className="num-ltr">{summary?.posted_count ?? 0}</span> — ملغاة:{' '}
          <span className="num-ltr">{summary?.cancelled_count ?? 0}</span>
        </p>
      </div>
    </div>
  )
}
