import { compareDecimal } from '../../../shared/utils/decimalCalc'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import { getPartyBalanceDisplay } from '../../parties/utils/balanceDisplay'
import type { FactorySettings } from '../../settings/types'
import type { PurchaseInvoice } from '../types'

interface PurchaseInvoicePrintViewProps {
  invoice: PurchaseInvoice
  settings: FactorySettings | null
}

/**
 * Standalone semantic A4 tabular print view for supplier purchase invoices (zero form controls).
 */
export function PurchaseInvoicePrintView({ invoice, settings }: PurchaseInvoicePrintViewProps) {
  const prev = getPartyBalanceDisplay('supplier', invoice.previous_balance_snapshot)
  const after = getPartyBalanceDisplay('supplier', invoice.total_with_previous)

  return (
    <section className="print-only text-black" dir="rtl">
      {invoice.status === 'cancelled' ? (
        <div className="mb-3 rounded border-2 border-red-700 bg-red-50 px-3 py-2 text-center text-sm font-extrabold text-red-800">
          فاتورة ملغاة — لا يُعتد بها محاسبياً
        </div>
      ) : null}
      <div className="mb-3 flex items-start justify-between border-b-2 border-slate-900 pb-2">
        <div>
          <h1 className="text-base font-bold">{settings?.factory_name || 'مصنع الطنطاوي'}</h1>
          {settings?.subtitle ? <p className="text-[10px] text-slate-700">{settings.subtitle}</p> : null}
          {settings?.management_line ? (
            <p className="text-[10px] font-semibold text-slate-800">{settings.management_line}</p>
          ) : null}
          {settings?.phones || settings?.address ? (
            <p className="mt-0.5 text-[9px] text-slate-600">
              {[settings?.address, settings?.phones].filter(Boolean).join(' • ')}
            </p>
          ) : null}
        </div>
        <div className="text-left">
          <p className="text-sm font-bold">فاتورة شراء رقم {invoice.invoice_number}</p>
          <p className="text-[10px]">المورد: {invoice.supplier_name}</p>
          <p className="num-ltr text-[10px]">التاريخ: {formatArabicDate(invoice.invoice_date)}</p>
          {invoice.supplier_invoice_ref ? (
            <p className="num-ltr text-[10px]">مرجع المورد: {invoice.supplier_invoice_ref}</p>
          ) : null}
        </div>
      </div>

      <table className="mb-3 w-full border-collapse text-right text-[10px]">
        <thead>
          <tr className="border-y border-slate-800 bg-slate-100 font-bold">
            <th className="px-2 py-1.5">#</th>
            <th className="px-2 py-1.5">الصنف</th>
            <th className="px-2 py-1.5">أتواب</th>
            <th className="px-2 py-1.5">القائم</th>
            <th className="px-2 py-1.5">التارة</th>
            <th className="px-2 py-1.5">الصافي</th>
            <th className="px-2 py-1.5">السعر</th>
            <th className="px-2 py-1.5">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((line, idx) => (
            <tr key={line.id} className="break-inside-avoid border-b border-slate-300">
              <td className="num-ltr px-2 py-1">{idx + 1}</td>
              <td className="px-2 py-1 font-semibold">{line.item_name}</td>
              <td className="num-ltr px-2 py-1">{line.rolls_count ?? '—'}</td>
              <td className="num-ltr px-2 py-1">{formatQty(line.gross_quantity)}</td>
              <td className="num-ltr px-2 py-1">{formatQty(line.tare_weight)}</td>
              <td className="num-ltr px-2 py-1 font-semibold">
                {formatQty(line.quantity)} {ITEM_SHORT_UNIT_LABELS[line.item_unit]}
              </td>
              <td className="num-ltr px-2 py-1">{formatMoney(line.unit_price)}</td>
              <td className="num-ltr px-2 py-1 font-bold">{formatMoney(line.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="grid grid-cols-2 gap-2 border-t border-slate-800 pt-2 text-[10px]">
        <div className="space-y-0.5">
          {compareDecimal(invoice.discount, '0', 2) > 0 ? (
            <p>الخصم: <strong className="num-ltr">{formatMoney(invoice.discount)}</strong> جنيه</p>
          ) : null}
          <p>صافي الفاتورة: <strong className="num-ltr">{formatMoney(invoice.total_amount)}</strong> جنيه</p>
          <p>المدفوع: <strong className="num-ltr">{formatMoney(invoice.paid_amount)}</strong> جنيه</p>
          <p>المتبقي من الفاتورة: <strong className="num-ltr">{formatMoney(invoice.remaining_amount)}</strong> جنيه</p>
        </div>
        <div className="space-y-0.5 text-left">
          <p>
            رصيد سابق ({prev.caption}): <strong className="num-ltr">{prev.formattedAbs}</strong> جنيه
          </p>
          <p className="text-[11px] font-bold">
            إجمالي الحساب بعد الفاتورة ({after.formalCaption}): <span className="num-ltr">{after.formattedAbs}</span> جنيه
          </p>
        </div>
      </div>
    </section>
  )
}
