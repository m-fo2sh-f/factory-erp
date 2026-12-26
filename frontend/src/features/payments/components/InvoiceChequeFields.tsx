import { TextInputField } from '../../../shared/components/FormField'
import { compareDecimal } from '../../../shared/utils/decimalCalc'
import { formatMoney } from '../../../shared/utils/formatters'

interface InvoiceChequeFieldsProps {
  idPrefix: string
  partyRole: 'trader' | 'supplier'
  enabled: boolean
  onToggle: (next: boolean) => void
  amount: string
  onAmountChange: (value: string) => void
  chequeNumber: string
  onChequeNumberChange: (value: string) => void
  dueDate: string
  onDueDateChange: (value: string) => void
  maxRemaining: string
  errors?: Record<string, string>
  disabled?: boolean
}

export function InvoiceChequeFields({
  idPrefix,
  partyRole,
  enabled,
  onToggle,
  amount,
  onAmountChange,
  chequeNumber,
  onChequeNumberChange,
  dueDate,
  onDueDateChange,
  maxRemaining,
  errors = {},
  disabled = false,
}: InvoiceChequeFieldsProps) {
  const actionLabel = partyRole === 'trader' ? 'تأكيد التحصيل' : 'تأكيد الصرف'
  const showRemainingHint = compareDecimal(maxRemaining, '0', 2) > 0

  return (
    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-amber-950">
            <input
              type="checkbox"
              disabled={disabled}
              checked={enabled}
              onChange={(e) => onToggle(e.target.checked)}
              className="h-4 w-4 rounded border-amber-400 text-[#1E3A5F]"
            />
          <span>يوجد شيك آجل مع الفاتورة؟ (اختياري)</span>
        </label>
        {enabled && showRemainingHint ? (
          <button
            type="button"
            onClick={() => onAmountChange(maxRemaining)}
            className="text-[11px] font-semibold text-[#1E3A5F] hover:underline"
          >
            ملء كامل المتبقي (<span className="num-ltr">{formatMoney(maxRemaining)}</span> ج)
          </button>
        ) : null}
      </div>

      {enabled ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <TextInputField
              id={`${idPrefix}_cheque_amount`}
              label="قيمة الشيك الآجل (جنيه)"
              compact
              inputMode="decimal"
              dir="auto"
              value={amount}
              onChange={onAmountChange}
              placeholder="0"
              error={errors.cheque_amount}
            />
            <TextInputField
              id={`${idPrefix}_cheque_number`}
              label="رقم الشيك (اختياري)"
              compact
              dir="auto"
              value={chequeNumber}
              onChange={onChequeNumberChange}
              placeholder="مثال: 445812"
              error={errors.cheque_number}
            />
            <TextInputField
              id={`${idPrefix}_cheque_due`}
              label="تاريخ استحقاق الشيك"
              type="date"
              compact
              dir="ltr"
              value={dueDate}
              onChange={onDueDateChange}
              error={errors.cheque_due_date}
            />
          </div>
          <p className="rounded-lg bg-white/80 px-3 py-2 text-[11px] leading-relaxed text-amber-950">
            <strong>مهم:</strong> الشيك الآجل بيتسجّل للمتابعة فقط <strong>ولا يُخصم من الحساب الآن</strong> —
            هيفضل رصيد الفاتورة مفتوح لحد ما تضغط <strong>«{actionLabel}»</strong> من الرئيسية أو كشف الحساب في ميعاد استحقاقه.
            ولو الفاتورة اتلغت قبل التحصيل، الشيك بيتلغي تلقائياً.
          </p>
        </>
      ) : (
        <p className="text-[11px] text-amber-900/80">
          الشيك الآجل لا يُخصم من الحساب إلا بعد تأكيد تحصيله/صرفه في ميعاده. علّم المربع لو مع الفاتورة شيك مؤجل.
        </p>
      )}
    </div>
  )
}
