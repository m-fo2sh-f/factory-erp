import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatMoney } from '../../../shared/utils/formatters'

export interface TopPartyRow {
  id: number
  name: string
  phone: string | null
  current_balance: string
}

interface DashboardTopPartiesProps {
  topDebtors: TopPartyRow[]
  topCreditors: TopPartyRow[]
}

export function DashboardTopParties({ topDebtors, topCreditors }: DashboardTopPartiesProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ArrowDownLeft className="h-4 w-4 text-[#1E3A5F]" />
            <span>أكثر 5 تجار عليهم فلوس لينا</span>
          </h2>
          <Link to="/parties" className="text-xs font-semibold text-[#1E3A5F] hover:underline">
            عرض الكل
          </Link>
        </div>
        {topDebtors.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">لا توجد مديونيات مستحقة عند التجار حالياً.</p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 text-xs">
            {topDebtors.map((trader, idx) => (
              <div key={trader.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="num-ltr flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-50 text-[11px] font-bold text-[#1E3A5F]">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{trader.name}</p>
                    {trader.phone ? (
                      <p className="num-ltr text-right text-[11px] text-slate-500">{trader.phone}</p>
                    ) : null}
                  </div>
                </div>
                <span className="shrink-0 font-bold text-[#1E3A5F]">
                  <span className="num-ltr">{formatMoney(trader.current_balance)}</span> جنيه
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ArrowUpRight className="h-4 w-4 text-amber-700" />
            <span>أكثر 5 موردين علينا ليهم فلوس</span>
          </h2>
          <Link to="/parties" className="text-xs font-semibold text-amber-800 hover:underline">
            عرض الكل
          </Link>
        </div>
        {topCreditors.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">ممتاز — لا توجد مستحقات معلقة للموردين حالياً.</p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 text-xs">
            {topCreditors.map((supplier, idx) => (
              <div key={supplier.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="num-ltr flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-50 text-[11px] font-bold text-amber-800">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{supplier.name}</p>
                    {supplier.phone ? (
                      <p className="num-ltr text-right text-[11px] text-slate-500">{supplier.phone}</p>
                    ) : null}
                  </div>
                </div>
                <span className="shrink-0 font-bold text-amber-800">
                  <span className="num-ltr">{formatMoney(supplier.current_balance)}</span> جنيه
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
