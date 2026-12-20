import { compareDecimal } from '../../../shared/utils/decimalCalc'
import { formatMoney } from '../../../shared/utils/formatters'
import { getPartyBalanceDisplay } from '../../parties/utils/balanceDisplay'
import type { PurchaseInvoice } from '../types'

interface PurchaseInvoiceTotalsCardProps {
  invoice: PurchaseInvoice
}

export function PurchaseInvoiceTotalsCard({ invoice }: PurchaseInvoiceTotalsCardProps) {
  const afterBalance = getPartyBalanceDisplay('supplier', invoice.total_with_previous)
  const previousBalance = getPartyBalanceDisplay('supplier', invoice.previous_balance_snapshot)

  return (
    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-sm">
      <div className="flex justify-between gap-2 text-slate-600">
        <span>إجمالي الأصناف</span>
        <span>
          <span className="num-ltr font-semibold">{formatMoney(invoice.subtotal)}</span> جنيه
        </span>
      </div>
      {compareDecimal(invoice.discount, '0', 2) > 0 ? (
        <div className="flex justify-between gap-2 text-slate-600">
          <span>خصم الفاتورة</span>
          <span className="font-semibold text-amber-800">
            − <span className="num-ltr">{formatMoney(invoice.discount)}</span> جنيه
          </span>
        </div>
      ) : null}
      <div className="flex justify-between gap-2 border-t border-slate-100 pt-1.5 font-bold text-slate-900">
        <span>صافي الفاتورة</span>
        <span>
          <span className="num-ltr">{formatMoney(invoice.total_amount)}</span> جنيه
        </span>
      </div>
      <div className="flex justify-between gap-2 text-slate-600">
        <span>المدفوع مع الفاتورة</span>
        <span className="font-semibold text-emerald-800">
          <span className="num-ltr">{formatMoney(invoice.paid_amount)}</span> جنيه
        </span>
      </div>
      <div className="flex justify-between gap-2 text-slate-700">
        <span>المتبقي من الفاتورة</span>
        <span className="font-bold">
          <span className="num-ltr">{formatMoney(invoice.remaining_amount)}</span> جنيه
        </span>
      </div>
      <div className="flex justify-between gap-2 border-t border-slate-100 pt-1.5 text-xs text-slate-600">
        <span>حساب المورد السابق ({previousBalance.caption})</span>
        <span>
          <span className="num-ltr">{previousBalance.formattedAbs}</span> جنيه
        </span>
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-sm font-bold text-[#1E3A5F]">
        <span>إجمالي حساب المورد بعد الفاتورة ({afterBalance.caption})</span>
        <span>
          <span className="num-ltr">{afterBalance.formattedAbs}</span> جنيه
        </span>
      </div>
    </div>
  )
}
