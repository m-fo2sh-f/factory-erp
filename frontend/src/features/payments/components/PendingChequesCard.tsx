import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'

export interface PendingChequeRow {
  id: number
  payment_number: string
  method: string
  amount: string
  cheque_number: string | null
  due_date: string | null
  status: string
}

export type LedgerConfirmAction = { kind: 'clear' | 'bounce' | 'cancel_payment'; id: number } | null

interface PendingChequesCardProps {
  cheques: PendingChequeRow[]
  confirmAction: LedgerConfirmAction
  isClearing: boolean
  isBouncing: boolean
  onSetConfirm: (next: LedgerConfirmAction) => void
  onClear: (id: number) => void
  onBounce: (id: number) => void
}

export function PendingChequesCard({
  cheques,
  confirmAction,
  isClearing,
  isBouncing,
  onSetConfirm,
  onClear,
  onBounce,
}: PendingChequesCardProps) {
  if (cheques.length === 0) return null

  return (
    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
      <p className="text-xs font-bold text-amber-900">شيكات آجلة معلقة (لا تؤثر على الرصيد بعد)</p>
      {cheques.map((chq) => (
        <div key={chq.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2.5 text-xs">
          <span>
            <strong className="num-ltr">{formatMoney(chq.amount)}</strong> جنيه
            {chq.cheque_number ? ` • شيك ${chq.cheque_number}` : ''}
            {chq.due_date ? ` • يستحق ${formatArabicDate(chq.due_date)}` : ''}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {confirmAction?.kind === 'clear' && confirmAction.id === chq.id ? (
              <>
                <button
                  type="button"
                  disabled={isClearing}
                  onClick={() => onClear(chq.id)}
                  className="min-h-8 rounded-md bg-emerald-700 px-2.5 font-semibold text-white disabled:opacity-60"
                >
                  تأكيد نهائي للتحصيل
                </button>
                <button
                  type="button"
                  disabled={isClearing}
                  onClick={() => onSetConfirm(null)}
                  className="min-h-8 rounded-md border border-slate-300 px-2 font-semibold text-slate-700"
                >
                  تراجع
                </button>
              </>
            ) : confirmAction?.kind === 'bounce' && confirmAction.id === chq.id ? (
              <>
                <button
                  type="button"
                  disabled={isBouncing}
                  onClick={() => onBounce(chq.id)}
                  className="min-h-8 rounded-md bg-red-700 px-2.5 font-semibold text-white disabled:opacity-60"
                >
                  تأكيد الارتداد
                </button>
                <button
                  type="button"
                  disabled={isBouncing}
                  onClick={() => onSetConfirm(null)}
                  className="min-h-8 rounded-md border border-slate-300 px-2 font-semibold text-slate-700"
                >
                  تراجع
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isClearing || isBouncing}
                  onClick={() => onSetConfirm({ kind: 'clear', id: chq.id })}
                  className="min-h-8 rounded-md bg-emerald-700 px-2.5 font-semibold text-white disabled:opacity-60"
                >
                  تأكيد التحصيل
                </button>
                <button
                  type="button"
                  disabled={isClearing || isBouncing}
                  onClick={() => onSetConfirm({ kind: 'bounce', id: chq.id })}
                  className="min-h-8 rounded-md border border-red-200 px-2.5 font-semibold text-red-700 disabled:opacity-60"
                >
                  ارتداد
                </button>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
