import { Clock } from 'lucide-react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'

export interface DashboardPendingCheque {
  id: number
  party_name: string
  party_type: 'supplier' | 'trader'
  amount: string
  cheque_number: string | null
  due_date: string | null
}

interface DashboardPendingChequesProps {
  cheques: DashboardPendingCheque[]
  chequeMsg: { type: 'success' | 'error'; text: string } | null
  confirmCheque: { kind: 'clear' | 'bounce'; id: number } | null
  isClearing: boolean
  isBouncing: boolean
  onSetConfirm: (next: { kind: 'clear' | 'bounce'; id: number } | null) => void
  onClear: (id: number) => void
  onBounce: (id: number) => void
}

export function DashboardPendingCheques({
  cheques,
  chequeMsg,
  confirmCheque,
  isClearing,
  isBouncing,
  onSetConfirm,
  onClear,
  onBounce,
}: DashboardPendingChequesProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <Clock className="h-4 w-4 text-[#1E3A5F]" />
        <span>شيكات آجلة معلقة</span>
      </h2>
      {chequeMsg ? (
        <div className="mt-2">
          <AlertBanner variant={chequeMsg.type} message={chequeMsg.text} />
        </div>
      ) : null}
      {cheques.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">لا توجد شيكات آجلة معلقة حالياً.</p>
      ) : (
        <div className="mt-3 space-y-2 text-xs">
          {cheques.map((chq) => (
            <div key={chq.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="font-semibold text-slate-900">{chq.party_name}</p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      chq.party_type === 'trader'
                        ? 'bg-sky-100 text-[#1E3A5F]'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {chq.party_type === 'trader' ? 'تاجر (تحصيل لينا)' : 'مورد (سداد علينا)'}
                  </span>
                </div>
                <p className="text-slate-600">
                  <span className="num-ltr font-semibold">{formatMoney(chq.amount)}</span> جنيه
                  {chq.cheque_number ? (
                    <>
                      {' '}• رقم <span className="num-ltr font-medium">{chq.cheque_number}</span>
                    </>
                  ) : null}
                  {chq.due_date ? ` • يستحق ${formatArabicDate(chq.due_date)}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {confirmCheque?.kind === 'clear' && confirmCheque.id === chq.id ? (
                  <>
                    <button
                      type="button"
                      disabled={isClearing}
                      onClick={() => onClear(chq.id)}
                      className="min-h-8 rounded-md bg-emerald-700 px-2.5 font-semibold text-white disabled:opacity-60"
                    >
                      تأكيد نهائي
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
                ) : confirmCheque?.kind === 'bounce' && confirmCheque.id === chq.id ? (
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
                      {chq.party_type === 'trader' ? 'تأكيد التحصيل' : 'تأكيد الصرف'}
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
      )}
    </div>
  )
}
