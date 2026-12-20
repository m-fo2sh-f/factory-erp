import { Eye } from 'lucide-react'
import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'
import { PURCHASE_STATUS_LABELS, type PurchaseInvoice } from '../types'

interface PurchaseInvoiceTableProps {
  invoices: PurchaseInvoice[]
  onView: (invoice: PurchaseInvoice) => void
}

export function PurchaseInvoiceTable({ invoices, onView }: PurchaseInvoiceTableProps) {
  return (
    <div className="space-y-3">
      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {invoices.map((invoice) => {
          const isPosted = invoice.status === 'posted'

          return (
            <div key={invoice.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">{invoice.supplier_name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <span className="num-ltr">{invoice.invoice_number}</span> •{' '}
                    <span className="num-ltr">{formatArabicDate(invoice.invoice_date)}</span>
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    isPosted
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-red-200 bg-red-50 text-red-800'
                  }`}
                >
                  {PURCHASE_STATUS_LABELS[invoice.status]}
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="text-xs">
                  <p className="text-sm font-bold text-slate-900">
                    <span className="num-ltr">{formatMoney(invoice.total_amount)}</span> جنيه
                  </p>
                  <p className="text-slate-500">
                    المدفوع: <span className="num-ltr">{formatMoney(invoice.paid_amount)}</span> •{' '}
                    المتبقي: <span className="num-ltr">{formatMoney(invoice.remaining_amount)}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onView(invoice)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>التفاصيل</span>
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
                <th className="px-4 py-3">رقم الفاتورة والتاريخ</th>
                <th className="px-4 py-3">المورد</th>
                <th className="px-4 py-3">الصافي</th>
                <th className="px-4 py-3">المدفوع / المتبقي</th>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3 text-left">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((invoice) => {
                const isPosted = invoice.status === 'posted'

                return (
                  <tr key={invoice.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="num-ltr font-semibold text-slate-900">{invoice.invoice_number}</p>
                      <p className="num-ltr text-xs text-slate-500">
                        {formatArabicDate(invoice.invoice_date)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{invoice.supplier_name}</p>
                      {invoice.supplier_invoice_ref ? (
                        <p className="text-xs text-slate-500">
                          فاتورة المورد رقم:{' '}
                          <span className="num-ltr">{invoice.supplier_invoice_ref}</span>
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900">
                      <span className="num-ltr">{formatMoney(invoice.total_amount)}</span> جنيه
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="text-emerald-800">
                        مدفوع: <span className="num-ltr font-semibold">{formatMoney(invoice.paid_amount)}</span>
                      </p>
                      <p className="text-amber-800">
                        متبقي:{' '}
                        <span className="num-ltr font-semibold">{formatMoney(invoice.remaining_amount)}</span>
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          isPosted
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-red-200 bg-red-50 text-red-800'
                        }`}
                      >
                        {PURCHASE_STATUS_LABELS[invoice.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-left">
                      <button
                        type="button"
                        onClick={() => onView(invoice)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>التفاصيل</span>
                      </button>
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
