import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { apiClient, extractApiErrorMessage } from '../../../shared/api/client'
import type { ApiEnvelope } from '../../../shared/api/types'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { SelectField } from '../../../shared/components/SelectField'
import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'
import { isPositiveQty } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import type { PartyItem } from '../../parties/types'
import { getPartyBalanceDisplay } from '../../parties/utils/balanceDisplay'

interface LedgerEntry {
  id: number
  transaction_date: string
  entry_type: string
  addition: string
  deduction: string
  balance_after: string
  description: string
}

interface LedgerResponse {
  opening_balance: string
  total_additions: string
  total_deductions: string
  closing_balance: string
  entries: LedgerEntry[]
}

interface PaymentRow {
  id: number
  payment_number: string
  method: string
  amount: string
  cheque_number: string | null
  due_date: string | null
  status: string
}

interface PartyLedgerModalProps {
  party: PartyItem
  onClose: () => void
}

export function PartyLedgerModal({ party, onClose }: PartyLedgerModalProps) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [method, setMethod] = useState<'cash' | 'bank' | 'instapay' | 'cheque' | 'discount'>('cash')
  const [amount, setAmount] = useState('')
  const [paymentDate, setPaymentDate] = useState(todayIso())
  const [dueDate, setDueDate] = useState('')
  const [chequeNumber, setChequeNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const ledgerQuery = useQuery({
    queryKey: ['parties', factoryKey, 'ledger', party.id, from, to],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get<ApiEnvelope<LedgerResponse>>(`/parties/${party.id}/ledger`, {
        params: { from: from || undefined, to: to || undefined },
        signal,
      })
      return res.data.data
    },
    enabled: Boolean(factoryKey),
  })

  const chequesQuery = useQuery({
    queryKey: ['payments', factoryKey, 'pending', party.id],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get<{ data: PaymentRow[] }>('/payments', {
        params: { party_id: party.id, status: 'pending', method: 'cheque', per_page: 20 },
        signal,
      })
      return res.data.data
    },
    enabled: Boolean(factoryKey),
  })

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['payments', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
    ])

  const createPay = useMutation({
    mutationFn: () =>
      apiClient.post('/payments', {
        party_id: party.id,
        kind: method === 'discount' ? 'discount' : 'payment',
        method,
        amount: amount.trim(),
        payment_date: paymentDate,
        due_date: method === 'cheque' ? dueDate : null,
        cheque_number: method === 'cheque' ? chequeNumber.trim() || null : null,
        notes: notes.trim() || null,
      }),
    onSuccess: async () => {
      await refresh()
      setAmount('')
      setNotes('')
      setChequeNumber('')
      setDueDate('')
      setMsg({
        type: 'success',
        text:
          method === 'cheque'
            ? 'تم تسجيل الشيك الآجل للمتابعة (لن يخصم من الحساب حتى تأكيد التحصيل)'
            : 'تم تسجيل الحركة وتحديث الرصيد بنجاح',
      })
    },
    onError: (err) => setMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تسجيل الدفعة') }),
  })

  const clearCheque = useMutation({
    mutationFn: (id: number) => apiClient.post(`/payments/${id}/clear`),
    onSuccess: async () => {
      await refresh()
      setMsg({ type: 'success', text: 'تم تأكيد تحصيل الشيك وتحديث كشف الحساب' })
    },
    onError: (err) => setMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تحصيل الشيك') }),
  })

  const bounceCheque = useMutation({
    mutationFn: (id: number) => apiClient.post(`/payments/${id}/bounce`),
    onSuccess: async () => {
      await refresh()
      setMsg({ type: 'success', text: 'تم تسجيل ارتداد الشيك' })
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setMsg(null)
    if (!isPositiveQty(amount)) return setMsg({ type: 'error', text: 'يرجى إدخال مبلغ صحيح أكبر من صفر' })
    if (method === 'cheque' && !dueDate) return setMsg({ type: 'error', text: 'يرجى تحديد تاريخ استحقاق الشيك' })
    createPay.mutate()
  }

  const bal = getPartyBalanceDisplay(party.type, ledgerQuery.data?.closing_balance ?? party.current_balance)
  const pendingCheques = chequesQuery.data ?? []

  return (
    <ModalDialog
      title={`كشف حساب ودفعات: ${party.name}`}
      description={`الرصيد الحالي: ${bal.formattedAbs} جنيه (${bal.caption})`}
      maxWidthClass="max-w-3xl"
      onClose={onClose}
    >
      <div className="space-y-4">
        {msg ? <AlertBanner variant={msg.type} message={msg.text} /> : null}

        <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <p className="text-xs font-bold text-slate-800">
            {party.type === 'trader' ? 'تسجيل تحصيل من التاجر / خصم تسوية' : 'تسجيل سداد للمورد / خصم تسوية'}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SelectField
              id="pay_method"
              label="الطريقة"
              compact
              value={method}
              onChange={(v) => setMethod(v as typeof method)}
              options={[
                { value: 'cash', label: 'نقدي (كاش)' },
                { value: 'bank', label: 'تحويل بنكي' },
                { value: 'instapay', label: 'إنستاباي' },
                { value: 'cheque', label: 'شيك آجل' },
                { value: 'discount', label: 'خصم تسوية (مثال: خصم شتوي)' },
              ]}
            />
            <TextInputField id="pay_amount" label="المبلغ (جنيه)" compact inputMode="decimal" dir="auto" value={amount} onChange={setAmount} />
            <TextInputField id="pay_date" label="التاريخ" type="date" compact dir="ltr" value={paymentDate} onChange={setPaymentDate} />
          </div>
          {method === 'cheque' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextInputField id="pay_chq_no" label="رقم الشيك (اختياري)" compact dir="auto" value={chequeNumber} onChange={setChequeNumber} />
              <TextInputField id="pay_due" label="تاريخ استحقاق الشيك" type="date" compact dir="ltr" value={dueDate} onChange={setDueDate} />
            </div>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <TextInputField id="pay_notes" label="بيان / ملاحظات (اختياري)" compact value={notes} onChange={setNotes} />
            </div>
            <button
              type="submit"
              disabled={createPay.isPending}
              className="min-h-11 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4A] disabled:opacity-60"
            >
              {createPay.isPending ? 'جاري الحفظ...' : 'تسجيل الحركة'}
            </button>
          </div>
        </form>

        {pendingCheques.length > 0 ? (
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="text-xs font-bold text-amber-900">شيكات آجلة معلقة (لا تؤثر على الرصيد بعد)</p>
            {pendingCheques.map((chq) => (
              <div key={chq.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2.5 text-xs">
                <span>
                  <strong className="num-ltr">{formatMoney(chq.amount)}</strong> جنيه
                  {chq.cheque_number ? ` • شيك ${chq.cheque_number}` : ''}
                  {chq.due_date ? ` • يستحق ${formatArabicDate(chq.due_date)}` : ''}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => clearCheque.mutate(chq.id)}
                    className="min-h-8 rounded-md bg-emerald-700 px-2.5 font-semibold text-white"
                  >
                    تأكيد التحصيل
                  </button>
                  <button
                    type="button"
                    onClick={() => bounceCheque.mutate(chq.id)}
                    className="min-h-8 rounded-md border border-red-200 px-2.5 font-semibold text-red-700"
                  >
                    ارتداد
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <div className="print-hidden grid grid-cols-2 gap-3">
          <TextInputField id="led_from" label="من تاريخ" type="date" compact dir="ltr" value={from} onChange={setFrom} />
          <TextInputField id="led_to" label="إلى تاريخ" type="date" compact dir="ltr" value={to} onChange={setTo} />
        </div>
        <div className="print-hidden flex justify-end">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>طباعة كشف الحساب A4</span>
          </button>
        </div>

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
              {(ledgerQuery.data?.entries ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                    لا توجد حركات مسجلة في هذه الفترة.
                  </td>
                </tr>
              ) : (
                (ledgerQuery.data?.entries ?? []).map((row) => (
                  <tr key={row.id}>
                    <td className="num-ltr px-3 py-2 text-slate-600">{formatArabicDate(row.transaction_date)}</td>
                    <td className="px-3 py-2 text-slate-900">{row.description}</td>
                    <td className="num-ltr px-3 py-2 text-slate-900">{Number(row.addition) > 0 ? formatMoney(row.addition) : '—'}</td>
                    <td className="num-ltr px-3 py-2 text-emerald-800">{Number(row.deduction) > 0 ? formatMoney(row.deduction) : '—'}</td>
                    <td className="num-ltr px-3 py-2 font-bold text-[#1E3A5F]">{formatMoney(row.balance_after)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </ModalDialog>
  )
}
