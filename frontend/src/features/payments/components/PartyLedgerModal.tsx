import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageCircle, Printer, X } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { apiClient, createIdempotencyKey, extractApiErrorMessage } from '../../../shared/api/client'
import type { ApiEnvelope } from '../../../shared/api/types'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { SelectField } from '../../../shared/components/SelectField'
import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'
import { isPositiveMoney } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import type { PartyItem } from '../../parties/types'
import { getPartyBalanceDisplay } from '../../parties/utils/balanceDisplay'
import { PartyLedgerPrintView } from './PartyLedgerPrintView'
import { WhatsAppStatementModal, type StatementPageAsset } from './WhatsAppStatementModal'
import { renderLedgerStatementImages } from '../utils/renderLedgerStatementImage'
import {
  buildStatementFileName,
  buildWhatsAppCaption,
  buildWhatsAppUrl,
  formatEgyptianWhatsAppPhone,
} from '../utils/whatsappStatement'
import {
  LEDGER_LINES_SEPARATOR,
  formatLedgerDescription,
  formatLedgerEntryLine,
  formatLedgerPaymentHint,
  type LedgerResponse,
} from '../utils/ledgerFormat'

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
  const { factoryKey, settings } = useAuth()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [method, setMethod] = useState<'cash' | 'bank' | 'instapay' | 'cheque' | 'discount'>('cash')
  const [amount, setAmount] = useState('')
  const [paymentDate, setPaymentDate] = useState(todayIso())
  const [printDate] = useState(() => todayIso())
  const [dueDate, setDueDate] = useState('')
  const [chequeNumber, setChequeNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [confirmAction, setConfirmAction] = useState<{
    kind: 'clear' | 'bounce' | 'cancel_payment'
    id: number
  } | null>(null)
  const payKeyRef = useRef<{ sig: string; key: string } | null>(null)
  const [waGenerating, setWaGenerating] = useState(false)
  const [waShareData, setWaShareData] = useState<{
    pages: StatementPageAsset[]
    caption: string
    waPhone: string | null
    rawPhone: string | null
    autoCopiedFirst: boolean
  } | null>(null)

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
    mutationFn: () => {
      const payload = {
        party_id: party.id,
        kind: method === 'discount' ? 'discount' : 'payment',
        method,
        amount: amount.trim(),
        payment_date: paymentDate,
        due_date: method === 'cheque' ? dueDate : null,
        cheque_number: method === 'cheque' ? chequeNumber.trim() || null : null,
        notes: notes.trim() || null,
      }
      const sig = JSON.stringify(payload)
      const key = payKeyRef.current?.sig === sig ? payKeyRef.current.key : createIdempotencyKey()
      payKeyRef.current = { sig, key }
      return apiClient.post('/payments', payload, { headers: { 'Idempotency-Key': key } })
    },
    onSuccess: async () => {
      payKeyRef.current = null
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
    onError: (err) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) payKeyRef.current = null
      setMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تسجيل الدفعة') })
    },
  })

  const clearCheque = useMutation({
    mutationFn: (id: number) => apiClient.post(`/payments/${id}/clear`),
    onSuccess: async () => {
      setConfirmAction(null)
      await refresh()
      setMsg({ type: 'success', text: 'تم تأكيد تحصيل الشيك وتحديث كشف الحساب' })
    },
    onError: (err) => {
      setConfirmAction(null)
      setMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تحصيل الشيك') })
    },
  })

  const bounceCheque = useMutation({
    mutationFn: (id: number) => apiClient.post(`/payments/${id}/bounce`),
    onSuccess: async () => {
      setConfirmAction(null)
      await refresh()
      setMsg({ type: 'success', text: 'تم تسجيل ارتداد الشيك' })
    },
    onError: (err) => {
      setConfirmAction(null)
      setMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تسجيل ارتداد الشيك') })
    },
  })

  const cancelPayment = useMutation({
    mutationFn: (id: number) => apiClient.post(`/payments/${id}/cancel`),
    onSuccess: async () => {
      setConfirmAction(null)
      await refresh()
      setMsg({ type: 'success', text: 'تم إلغاء السند وعكس أثره في كشف الحساب' })
    },
    onError: (err) => {
      setConfirmAction(null)
      setMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر إلغاء السند') })
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setMsg(null)
    if (!isPositiveMoney(amount)) return setMsg({ type: 'error', text: 'يرجى إدخال مبلغ صحيح أكبر من صفر (بحد أقصى خانتين عشريتين)' })
    if (method === 'cheque' && !dueDate) return setMsg({ type: 'error', text: 'يرجى تحديد تاريخ استحقاق الشيك' })
    createPay.mutate()
  }

  const handleShareWhatsApp = async () => {
    const ledger = ledgerQuery.data
    if (!ledger) return

    setMsg(null)
    setWaGenerating(true)
    try {
      const rawPhone = ledger.party.phone || party.phone || null
      const waPhone = formatEgyptianWhatsAppPhone(rawPhone)
      const caption = buildWhatsAppCaption(party, ledger, settings, from, to)
      const blobs = await renderLedgerStatementImages({
        party,
        ledger,
        settings,
        from,
        to,
        printDate,
      })

      const totalPages = blobs.length
      const pages: StatementPageAsset[] = blobs.map((blob, idx) => ({
        blob,
        fileName: buildStatementFileName(party.name, from, to, idx + 1, totalPages),
      }))
      const files = pages.map((p) => new File([p.blob], p.fileName, { type: 'image/png' }))

      if (typeof navigator.canShare === 'function' && navigator.canShare({ files })) {
        try {
          await navigator.share({
            files,
            title: `كشف حساب ${party.name}`,
            text: caption,
          })
          return
        } catch (shareErr) {
          if (shareErr instanceof DOMException && shareErr.name === 'AbortError') {
            return
          }
          // Fall through to desktop copy/preview modal if native share fails.
        }
      }

      let autoCopiedFirst = false
      const firstPage = pages[0]
      if (firstPage && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': firstPage.blob })])
          autoCopiedFirst = true
        } catch {
          autoCopiedFirst = false
        }
      }

      setWaShareData({ pages, caption, waPhone, rawPhone, autoCopiedFirst })

      if (autoCopiedFirst && waPhone) {
        window.open(buildWhatsAppUrl(waPhone, caption), '_blank', 'noopener,noreferrer')
      }
    } catch (err) {
      setMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تجهيز صورة كشف الحساب',
      })
    } finally {
      setWaGenerating(false)
    }
  }

  const bal = getPartyBalanceDisplay(party.type, ledgerQuery.data?.closing_balance ?? party.current_balance)
  const pendingCheques = chequesQuery.data ?? []

  const hasUnsavedPayment = Boolean(amount.trim() || notes.trim() || chequeNumber.trim() || dueDate.trim())
  const isBusy = createPay.isPending || clearCheque.isPending || bounceCheque.isPending || cancelPayment.isPending

  return (
    <ModalDialog
      title={`كشف حساب ودفعات: ${party.name}`}
      description={`إجمالي الحساب: ${bal.formattedAbs} جنيه (${bal.formalCaption})`}
      maxWidthClass="max-w-3xl"
      hideHeaderOnPrint
      hasUnsavedChanges={hasUnsavedPayment}
      isSaving={isBusy}
      onClose={onClose}
    >
      {ledgerQuery.data ? (
        <PartyLedgerPrintView
          party={party}
          ledger={ledgerQuery.data}
          settings={settings}
          from={from}
          to={to}
          printDate={printDate}
        />
      ) : null}

      <div className="print-hidden space-y-4">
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
                <div className="flex flex-wrap gap-1.5">
                  {confirmAction?.kind === 'clear' && confirmAction.id === chq.id ? (
                    <>
                      <button
                        type="button"
                        disabled={clearCheque.isPending}
                        onClick={() => clearCheque.mutate(chq.id)}
                        className="min-h-8 rounded-md bg-emerald-700 px-2.5 font-semibold text-white disabled:opacity-60"
                      >
                        تأكيد نهائي للتحصيل
                      </button>
                      <button
                        type="button"
                        disabled={clearCheque.isPending}
                        onClick={() => setConfirmAction(null)}
                        className="min-h-8 rounded-md border border-slate-300 px-2 font-semibold text-slate-700"
                      >
                        تراجع
                      </button>
                    </>
                  ) : confirmAction?.kind === 'bounce' && confirmAction.id === chq.id ? (
                    <>
                      <button
                        type="button"
                        disabled={bounceCheque.isPending}
                        onClick={() => bounceCheque.mutate(chq.id)}
                        className="min-h-8 rounded-md bg-red-700 px-2.5 font-semibold text-white disabled:opacity-60"
                      >
                        تأكيد الارتداد
                      </button>
                      <button
                        type="button"
                        disabled={bounceCheque.isPending}
                        onClick={() => setConfirmAction(null)}
                        className="min-h-8 rounded-md border border-slate-300 px-2 font-semibold text-slate-700"
                      >
                        تراجع
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={clearCheque.isPending || bounceCheque.isPending}
                        onClick={() => setConfirmAction({ kind: 'clear', id: chq.id })}
                        className="min-h-8 rounded-md bg-emerald-700 px-2.5 font-semibold text-white disabled:opacity-60"
                      >
                        تأكيد التحصيل
                      </button>
                      <button
                        type="button"
                        disabled={clearCheque.isPending || bounceCheque.isPending}
                        onClick={() => setConfirmAction({ kind: 'bounce', id: chq.id })}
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
        ) : null}

        <div className="print-hidden grid grid-cols-2 gap-3">
          <TextInputField id="led_from" label="من تاريخ" type="date" compact dir="ltr" value={from} onChange={setFrom} />
          <TextInputField id="led_to" label="إلى تاريخ" type="date" compact dir="ltr" value={to} onChange={setTo} />
        </div>
        <div className="print-hidden flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">الترتيب: من الأحدث للأقدم</span>
            {from || to ? (
              <button
                type="button"
                onClick={() => {
                  setFrom('')
                  setTo('')
                }}
                className="inline-flex min-h-7 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                <X className="h-3 w-3" />
                <span>عرض كل الفترات</span>
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!ledgerQuery.data || ledgerQuery.isFetching || waGenerating}
              onClick={handleShareWhatsApp}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>{waGenerating ? 'جاري تجهيز الصورة...' : 'إرسال واتساب (صورة)'}</span>
            </button>
            <button
              type="button"
              disabled={!ledgerQuery.data || ledgerQuery.isFetching}
              onClick={() => window.print()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>طباعة كشف الحساب A4</span>
            </button>
          </div>
        </div>

        {ledgerQuery.data ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[11px] text-slate-500">رصيد بداية الفترة</p>
              <p className="num-ltr mt-0.5 text-xs font-bold text-slate-800">
                {formatMoney(ledgerQuery.data.opening_balance)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[11px] text-slate-500">إجمالي الإضافات</p>
              <p className="num-ltr mt-0.5 text-xs font-bold text-slate-900">
                {formatMoney(ledgerQuery.data.total_additions)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[11px] text-slate-500">إجمالي التنزيلات</p>
              <p className="num-ltr mt-0.5 text-xs font-bold text-emerald-800">
                {formatMoney(ledgerQuery.data.total_deductions)}
              </p>
            </div>
            <div className="rounded-lg border border-[#1E3A5F]/20 bg-sky-50/70 px-3 py-2">
              <p className="text-[11px] font-semibold text-[#1E3A5F]">إجمالي الحساب</p>
              <p className="num-ltr mt-0.5 text-sm font-bold text-[#1E3A5F]">
                {bal.formattedAbs}
              </p>
              <p className="text-[10px] font-semibold text-slate-600">{bal.formalCaption}</p>
            </div>
          </div>
        ) : null}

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
                (ledgerQuery.data?.entries ?? []).map((row) => {
                  const paymentHint = formatLedgerPaymentHint(row.payment_meta)
                  const canCancelStandalonePayment =
                    row.reference_type === 'payment' &&
                    row.entry_type !== 'reversal' &&
                    row.reference_id !== null
                  const alreadyReversed =
                    canCancelStandalonePayment &&
                    (ledgerQuery.data?.entries ?? []).some(
                      (other) =>
                        other.entry_type === 'reversal' &&
                        other.reference_type === 'payment' &&
                        other.reference_id === row.reference_id,
                    )
                  return (
                    <tr key={row.id} className="align-top">
                      <td className="num-ltr whitespace-nowrap px-3 py-2 text-slate-600">{formatArabicDate(row.transaction_date)}</td>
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
                                  disabled={cancelPayment.isPending}
                                  onClick={() => cancelPayment.mutate(row.reference_id!)}
                                  className="rounded bg-red-700 px-2 py-0.5 text-[10px] font-semibold text-white disabled:opacity-60"
                                >
                                  تأكيد الإلغاء
                                </button>
                                <button
                                  type="button"
                                  disabled={cancelPayment.isPending}
                                  onClick={() => setConfirmAction(null)}
                                  className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600"
                                >
                                  تراجع
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={cancelPayment.isPending}
                                onClick={() => setConfirmAction({ kind: 'cancel_payment', id: row.reference_id! })}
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
                      <td className="num-ltr whitespace-nowrap px-3 py-2 text-slate-900">{Number(row.addition) > 0 ? formatMoney(row.addition) : '—'}</td>
                      <td className="num-ltr whitespace-nowrap px-3 py-2 text-emerald-800">{Number(row.deduction) > 0 ? formatMoney(row.deduction) : '—'}</td>
                      <td className="num-ltr whitespace-nowrap px-3 py-2 font-bold text-[#1E3A5F]">{formatMoney(row.balance_after)}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {waShareData ? (
        <WhatsAppStatementModal
          partyName={party.name}
          waPhone={waShareData.waPhone}
          rawPhone={waShareData.rawPhone}
          caption={waShareData.caption}
          pages={waShareData.pages}
          autoCopiedFirst={waShareData.autoCopiedFirst}
          onClose={() => setWaShareData(null)}
        />
      ) : null}
    </ModalDialog>
  )
}
