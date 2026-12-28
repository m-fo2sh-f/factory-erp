import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import type { FactorySettings } from '../../settings/types'
import type { ReturnDoc } from '../types'

interface ReturnPrintViewProps {
  doc: ReturnDoc
  settings?: FactorySettings | null
}

/**
 * Standalone semantic A4 tabular print view for sales & purchase returns (zero form controls).
 */
export function ReturnPrintView({ doc, settings }: ReturnPrintViewProps) {
  const title = doc.type === 'sales_return' ? 'فاتورة مرتجع من تاجر' : 'فاتورة مرتجع لمورد'
  const partyLabel = doc.type === 'sales_return' ? 'التاجر' : 'المورد'

  return (
    <section className="print-only text-black" dir="rtl">
      {doc.status === 'cancelled' ? (
        <div className="mb-3 rounded border-2 border-red-700 bg-red-50 px-3 py-2 text-center text-sm font-extrabold text-red-800">
          فاتورة مرتجع ملغاة — لا يُعتد بها محاسبياً
        </div>
      ) : null}
      <div className="mb-3 flex items-start justify-between border-b-2 border-slate-900 pb-2">
        <div>
          {settings ? (
            <>
              <p className="text-base font-bold text-slate-900">{settings.factory_name || 'مصنع الطنطاوي'}</p>
              {settings.subtitle ? <p className="text-[10px] text-slate-700">{settings.subtitle}</p> : null}
              {settings.management_line ? (
                <p className="text-[10px] font-semibold text-slate-800">{settings.management_line}</p>
              ) : null}
              {settings.phones || settings.address ? (
                <p className="mt-0.5 text-[9px] text-slate-600">
                  {[settings.address, settings.phones].filter(Boolean).join(' • ')}
                </p>
              ) : null}
            </>
          ) : null}
          <h1 className="text-sm font-bold">{title}</h1>
          <p className="text-[10px] text-slate-700">
            {partyLabel}: <span className="font-semibold">{doc.party_name}</span>
          </p>
          {doc.original_invoice_id ? (
            <p className="text-[9px] text-slate-600">
              مرتبط بالفاتورة الأصلية رقم <span className="num-ltr">#{doc.original_invoice_id}</span>
            </p>
          ) : doc.is_legacy ? (
            <p className="text-[9px] text-amber-800">مرتجع تاريخي غير مرتبط بفاتورة أصلية</p>
          ) : null}
        </div>
        <div className="text-left text-[10px]">
          <p className="num-ltr text-sm font-bold">{doc.return_number}</p>
          <p className="num-ltr">التاريخ: {formatArabicDate(doc.return_date)}</p>
          <p>الحالة: {doc.status === 'cancelled' ? 'ملغي' : 'مرحل'}</p>
        </div>
      </div>

      <table className="mb-3 w-full border-collapse text-right text-[10px]">
        <thead>
          <tr className="border-y border-slate-800 bg-slate-100 font-bold">
            <th className="px-2 py-1.5">#</th>
            <th className="px-2 py-1.5">الصنف</th>
            <th className="px-2 py-1.5">الحالة</th>
            <th className="px-2 py-1.5">الكمية</th>
            <th className="px-2 py-1.5">السعر</th>
            <th className="px-2 py-1.5">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {doc.items.map((line, idx) => (
            <tr key={line.id} className="break-inside-avoid border-b border-slate-300">
              <td className="num-ltr px-2 py-1">{idx + 1}</td>
              <td className="px-2 py-1 font-semibold">{line.item_name}</td>
              <td className="px-2 py-1">{line.condition === 'good' ? 'سليم' : 'تالف'}</td>
              <td className="px-2 py-1">
                <span className="num-ltr">{formatQty(line.quantity)}</span>{' '}
                {ITEM_SHORT_UNIT_LABELS[line.item_unit]}
              </td>
              <td className="num-ltr px-2 py-1">{formatMoney(line.unit_price)}</td>
              <td className="num-ltr px-2 py-1 font-bold">{formatMoney(line.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-wrap justify-between gap-2 border-t border-slate-800 pt-2 text-[10px]">
        <p>
          رد كاش: <strong className="num-ltr">{formatMoney(doc.refunded_amount)}</strong> جنيه
        </p>
        <p className="text-[11px] font-bold">
          إجمالي المرتجع: <span className="num-ltr">{formatMoney(doc.total_amount)}</span> جنيه
        </p>
      </div>

      {doc.notes ? (
        <p className="mt-2 border-t border-slate-300 pt-1.5 text-[9px] text-slate-700">
          ملاحظات: {doc.notes}
        </p>
      ) : null}
    </section>
  )
}
