import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'
import {
  LEDGER_LINES_SEPARATOR,
  formatLedgerDescription,
  formatLedgerEntryLine,
  formatLedgerPaymentHint,
  type LedgerResponse,
} from '../utils/ledgerFormat'
import type { LedgerConfirmAction } from './PendingChequesCard'

interface LedgerEntriesTableProps {
  entries: LedgerResponse['entries']
  confirmAction: LedgerConfirmAction
  isCancelling: boolean
  onSetConfirm: (next: LedgerConfirmAction) => void
  onCancelPayment: (paymentId: number) => void
}

export function LedgerEntriesTable({
  entries,
  confirmAction,
  isCancelling,
  onSetConfirm,
  onCancelPayment,
}: LedgerEntriesTableProps) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-right text-xs">
        <thead className="border-b border-slate-200 bg-slate-50 font-bold text-slate-700">
          <tr>
            <th className="px-3 py-2">التاريخ</th>
            <th className="px-3 py-2">البيان</th>
            <th className="px-3 py-2">إضافة</th>
            <th className="px-3 py-2">تنزيل</th>
            <th className="px-3 py-2">الرصيد</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {entries.length === 0 ? (
            <tr>
              <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                لا توجد حركات مسجلة في هذه الفترة.
              </td>
            </tr>
          ) : (
            entries.map((row) => {
              const paymentHint = formatLedgerPaymentHint(row.payment_meta)
              const canCancelStandalonePayment =
                row.reference_type === 'payment' &&
                row.entry_type !== 'reversal' &&
                row.reference_id !== null
              const alreadyReversed =
                canCancelStandalonePayment &&
                entries.some(
                  (other) =>
                    other.entry_type === 'reversal' &&
                    other.reference_type === 'payment' &&
                    other.reference_id === row.reference_id,
                )
              return (
                <tr key={row.id} className="align-top">
                  <td className="num-ltr whitespace-nowrap px-3 py-2 text-slate-600">
                    {formatArabicDate(row.transaction_date)}
                  </td>
                  <td className="px-3 py-2 text-slate-900">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-1.5">
                        <span className="font-semibold">
                          {formatLedgerDescription(row.description, row.reference_number)}
                        </span>
                        {row.reference_number ? (
                          <span className="num-ltr text-[11px] font-normal text-slate-400">
                            #{row.reference_number}
                          </span>
                        ) : null}
                        {paymentHint ? (
                          <span className="text-[11px] text-slate-500">({paymentHint})</span>
                        ) : null}
                      </div>
                      {canCancelStandalonePayment && !alreadyReversed && row.reference_id ? (
                        confirmAction?.kind === 'cancel_payment' && confirmAction.id === row.reference_id ? (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              disabled={isCancelling}
                              onClick={() => onCancelPayment(row.reference_id!)}
                              className="rounded bg-red-700 px-2 py-0.5 text-[10px] font-semibold text-white disabled:opacity-60"
                            >
                              تأكيد الإلغاء
                            </button>
                            <button
                              type="button"
                              disabled={isCancelling}
                              onClick={() => onSetConfirm(null)}
                              className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600"
                            >
                              تراجع
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isCancelling}
                            onClick={() => onSetConfirm({ kind: 'cancel_payment', id: row.reference_id! })}
                            className="rounded border border-red-200 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                          >
                            إلغاء السند
                          </button>
                        )
                      ) : null}
                    </div>
                    {row.lines.length > 0 ? (
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        {row.lines.map(formatLedgerEntryLine).join(LEDGER_LINES_SEPARATOR)}
                      </p>
                    ) : null}
                  </td>
                  <td className="num-ltr whitespace-nowrap px-3 py-2 text-slate-900">
                    {Number(row.addition) > 0 ? formatMoney(row.addition) : '—'}
                  </td>
                  <td className="num-ltr whitespace-nowrap px-3 py-2 text-emerald-800">
                    {Number(row.deduction) > 0 ? formatMoney(row.deduction) : '—'}
                  </td>
                  <td className="num-ltr whitespace-nowrap px-3 py-2 font-bold text-[#1E3A5F]">
                    {formatMoney(row.balance_after)}
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}
