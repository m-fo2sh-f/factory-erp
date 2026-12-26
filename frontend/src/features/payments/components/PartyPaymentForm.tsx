import type { FormEvent } from 'react'
import { TextInputField } from '../../../shared/components/FormField'
import { SelectField } from '../../../shared/components/SelectField'
import type { PartyType } from '../../parties/types'

export type LedgerPaymentMethod = 'cash' | 'bank' | 'instapay' | 'cheque' | 'discount'

interface PartyPaymentFormProps {
  partyType: PartyType
  method: LedgerPaymentMethod
  onMethodChange: (val: LedgerPaymentMethod) => void
  amount: string
  onAmountChange: (val: string) => void
  paymentDate: string
  onPaymentDateChange: (val: string) => void
  chequeNumber: string
  onChequeNumberChange: (val: string) => void
  dueDate: string
  onDueDateChange: (val: string) => void
  notes: string
  onNotesChange: (val: string) => void
  fieldErrors: Record<string, string>
  isSaving: boolean
  onSubmit: (e: FormEvent) => void
}

export function PartyPaymentForm({
  partyType,
  method,
  onMethodChange,
  amount,
  onAmountChange,
  paymentDate,
  onPaymentDateChange,
  chequeNumber,
  onChequeNumberChange,
  dueDate,
  onDueDateChange,
  notes,
  onNotesChange,
  fieldErrors,
  isSaving,
  onSubmit,
}: PartyPaymentFormProps) {
  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
      <p className="text-xs font-bold text-slate-800">
        {partyType === 'trader' ? 'تسجيل تحصيل من التاجر / خصم تسوية' : 'تسجيل سداد للمورد / خصم تسوية'}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SelectField
          id="pay_method"
          label="الطريقة"
          compact
          disabled={isSaving}
          value={method}
          onChange={(v) => onMethodChange(v as LedgerPaymentMethod)}
          options={[
            { value: 'cash', label: 'نقدي (كاش)' },
            { value: 'bank', label: 'تحويل بنكي' },
            { value: 'instapay', label: 'إنستاباي' },
            { value: 'cheque', label: 'شيك آجل' },
            { value: 'discount', label: 'خصم تسوية (مثال: خصم شتوي)' },
          ]}
        />
        <TextInputField
          id="pay_amount"
          label="المبلغ (جنيه)"
          compact
          inputMode="decimal"
          dir="auto"
          value={amount}
          onChange={onAmountChange}
          error={fieldErrors.amount}
        />
        <TextInputField
          id="pay_date"
          label="التاريخ"
          type="date"
          compact
          dir="ltr"
          value={paymentDate}
          onChange={onPaymentDateChange}
          error={fieldErrors.payment_date}
        />
      </div>
      {method === 'cheque' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextInputField
            id="pay_chq_no"
            label="رقم الشيك (اختياري)"
            compact
            dir="auto"
            value={chequeNumber}
            onChange={onChequeNumberChange}
            error={fieldErrors.cheque_number}
          />
          <TextInputField
            id="pay_due"
            label="تاريخ استحقاق الشيك"
            type="date"
            compact
            dir="ltr"
            value={dueDate}
            onChange={onDueDateChange}
            error={fieldErrors.due_date}
          />
        </div>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <TextInputField
            id="pay_notes"
            label="بيان / ملاحظات (اختياري)"
            compact
            value={notes}
            onChange={onNotesChange}
            error={fieldErrors.notes}
          />
        </div>
        <button
          type="submit"
          disabled={isSaving}
          className="min-h-11 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4A] disabled:opacity-60"
        >
          {isSaving ? 'جاري الحفظ...' : 'تسجيل الحركة'}
        </button>
      </div>
    </form>
  )
}
