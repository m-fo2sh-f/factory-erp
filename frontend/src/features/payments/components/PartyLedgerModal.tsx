import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageCircle, Printer, X } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import {
  apiClient,
  createIdempotencyKey,
  extractApiErrorMessage,
  extractApiFieldErrors,
} from '../../../shared/api/client'
import type { ApiEnvelope } from '../../../shared/api/types'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { focusFirstFieldError } from '../../../shared/utils/focusFirstError'
import { formatMoney } from '../../../shared/utils/formatters'
import { isPositiveMoney } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import type { PartyItem } from '../../parties/types'
import { getPartyBalanceDisplay } from '../../parties/utils/balanceDisplay'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import type { LedgerResponse } from '../utils/ledgerFormat'
import { renderLedgerStatementImages } from '../utils/renderLedgerStatementImage'
import {
  buildStatementFileName,
  buildWhatsAppCaption,
  buildWhatsAppUrl,
  formatEgyptianWhatsAppPhone,
} from '../utils/whatsappStatement'
import { LedgerEntriesTable } from './LedgerEntriesTable'
import { PartyLedgerPrintView } from './PartyLedgerPrintView'
import { PartyPaymentForm, type LedgerPaymentMethod } from './PartyPaymentForm'
import { PendingChequesCard, type LedgerConfirmAction, type PendingChequeRow } from './PendingChequesCard'
import { WhatsAppStatementModal, type StatementPageAsset } from './WhatsAppStatementModal'

function resolvePaymentErrorId(key: string): string | null {
  if (key === 'amount') return 'pay_amount'
  if (key === 'payment_date') return 'pay_date'
  if (key === 'due_date') return 'pay_due'
  if (key === 'cheque_number') return 'pay_chq_no'
  if (key === 'notes') return 'pay_notes'
  return null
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
  const [method, setMethod] = useState<LedgerPaymentMethod>('cash')
  const [amount, setAmount] = useState('')
  const [paymentDate, setPaymentDate] = useState(todayIso())
  const [printDate] = useState(() => todayIso())
  const [dueDate, setDueDate] = useState('')
  const [chequeNumber, setChequeNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [confirmAction, setConfirmAction] = useState<LedgerConfirmAction>(null)
  const payKeyRef = useRef<{ sig: string; key: string } | null>(null)
  const actionKeysRef = useRef<Map<string, string>>(new Map())
  const getActionKey = (action: string, id: number): string => {
    const k = `${action}:${id}`
    const existing = actionKeysRef.current.get(k)
    if (existing) return existing
    const created = createIdempotencyKey()
    actionKeysRef.current.set(k, created)
    return created
  }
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
      const res = await apiClient.get<{ data: PendingChequeRow[] }>('/payments', {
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
      setFieldErrors({})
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
      const extracted = extractApiFieldErrors(err)
      setFieldErrors(extracted)
      if (Object.keys(extracted).length > 0) focusFirstFieldError(extracted, resolvePaymentErrorId)
      setMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تسجيل الدفعة') })
    },
  })

  const clearCheque = useMutation({
    mutationFn: (id: number) =>
      apiClient.post(`/payments/${id}/clear`, undefined, {
        headers: { 'Idempotency-Key': getActionKey('clear', id) },
      }),
    onSuccess: async (_res, id) => {
      actionKeysRef.current.delete(`clear:${id}`)
      setConfirmAction(null)
      await refresh()
      setMsg({ type: 'success', text: 'تم تأكيد تحصيل الشيك وتحديث كشف الحساب' })
    },
    onError: (err, id) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) actionKeysRef.current.delete(`clear:${id}`)
      setConfirmAction(null)
      setMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تحصيل الشيك') })
    },
  })

  const bounceCheque = useMutation({
    mutationFn: (id: number) =>
      apiClient.post(`/payments/${id}/bounce`, undefined, {
        headers: { 'Idempotency-Key': getActionKey('bounce', id) },
      }),
    onSuccess: async (_res, id) => {
      actionKeysRef.current.delete(`bounce:${id}`)
      setConfirmAction(null)
      await refresh()
      setMsg({ type: 'success', text: 'تم تسجيل ارتداد الشيك' })
    },
    onError: (err, id) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) actionKeysRef.current.delete(`bounce:${id}`)
      setConfirmAction(null)
      setMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تسجيل ارتداد الشيك') })
    },
  })

  const cancelPayment = useMutation({
    mutationFn: (id: number) =>
      apiClient.post(`/payments/${id}/cancel`, undefined, {
        headers: { 'Idempotency-Key': getActionKey('cancel', id) },
      }),
    onSuccess: async (_res, id) => {
      actionKeysRef.current.delete(`cancel:${id}`)
      setConfirmAction(null)
      await refresh()
      setMsg({ type: 'success', text: 'تم إلغاء السند وعكس أثره في كشف الحساب' })
    },
    onError: (err, id) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) actionKeysRef.current.delete(`cancel:${id}`)
      setConfirmAction(null)
      setMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر إلغاء السند') })
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setMsg(null)
    setFieldErrors({})
    const errs: Record<string, string> = {}
    if (!isPositiveMoney(amount)) errs.amount = 'يرجى إدخال مبلغ صحيح أكبر من صفر (بحد أقصى خانتين عشريتين)'
    if (method === 'cheque' && !dueDate) errs.due_date = 'يرجى تحديد تاريخ استحقاق الشيك'
    const first = Object.values(errs)[0]
    if (first) {
      setFieldErrors(errs)
      setMsg({ type: 'error', text: first })
      focusFirstFieldError(errs, resolvePaymentErrorId)
      return
    }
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
      const blobs = await renderLedgerStatementImages({ party, ledger, settings, from, to, printDate })
      const pages: StatementPageAsset[] = blobs.map((blob, idx) => ({
        blob,
        fileName: buildStatementFileName(party.name, from, to, idx + 1, blobs.length),
      }))
      const files = pages.map((p) => new File([p.blob], p.fileName, { type: 'image/png' }))

      if (typeof navigator.canShare === 'function' && navigator.canShare({ files })) {
        try {
          await navigator.share({ files, title: `كشف حساب ${party.name}`, text: caption })
          return
        } catch (shareErr) {
          if (shareErr instanceof DOMException && shareErr.name === 'AbortError') return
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
      if (autoCopiedFirst && waPhone) window.open(buildWhatsAppUrl(waPhone, caption), '_blank', 'noopener,noreferrer')
    } catch (err) {
      setMsg({ type: 'error', text: err instanceof Error ? err.message : 'تعذر تجهيز صورة كشف الحساب' })
    } finally {
      setWaGenerating(false)
    }
  }

  const bal = getPartyBalanceDisplay(party.type, ledgerQuery.data?.closing_balance ?? party.current_balance)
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
        <PartyLedgerPrintView party={party} ledger={ledgerQuery.data} settings={settings} from={from} to={to} printDate={printDate} />
      ) : null}

      <div className="print-hidden space-y-4">
        {msg ? <AlertBanner variant={msg.type} message={msg.text} /> : null}
        {ledgerQuery.isError ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
            <span>تعذر تحميل كشف الحساب — تحقق من الاتصال بالخادم.</span>
            <button type="button" onClick={() => void ledgerQuery.refetch()} className="rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800">
              إعادة المحاولة
            </button>
          </div>
        ) : null}

        <PartyPaymentForm
          partyType={party.type}
          method={method}
          onMethodChange={setMethod}
          amount={amount}
          onAmountChange={setAmount}
          paymentDate={paymentDate}
          onPaymentDateChange={setPaymentDate}
          chequeNumber={chequeNumber}
          onChequeNumberChange={setChequeNumber}
          dueDate={dueDate}
          onDueDateChange={setDueDate}
          notes={notes}
          onNotesChange={setNotes}
          fieldErrors={fieldErrors}
          isSaving={createPay.isPending}
          onSubmit={handleSubmit}
        />

        {chequesQuery.isError ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
            <span>تعذر تحميل الشيكات الآجلة المعلقة.</span>
            <button type="button" onClick={() => void chequesQuery.refetch()} className="rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800">
              إعادة المحاولة
            </button>
          </div>
        ) : null}

        <PendingChequesCard
          cheques={chequesQuery.data ?? []}
          confirmAction={confirmAction}
          isClearing={clearCheque.isPending}
          isBouncing={bounceCheque.isPending}
          onSetConfirm={setConfirmAction}
          onClear={(id) => clearCheque.mutate(id)}
          onBounce={(id) => bounceCheque.mutate(id)}
        />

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
              <p className="text-[11px] text-slate-500">رصيد سابق</p>
              <p className="num-ltr mt-0.5 text-xs font-bold text-slate-800">{getPartyBalanceDisplay(party.type, ledgerQuery.data.opening_balance).formattedAbs}</p>
              <p className="text-[10px] font-semibold text-slate-500">{getPartyBalanceDisplay(party.type, ledgerQuery.data.opening_balance).caption}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[11px] text-slate-500">إجمالي الإضافات</p>
              <p className="num-ltr mt-0.5 text-xs font-bold text-slate-900">{formatMoney(ledgerQuery.data.total_additions)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[11px] text-slate-500">إجمالي التنزيلات</p>
              <p className="num-ltr mt-0.5 text-xs font-bold text-emerald-800">{formatMoney(ledgerQuery.data.total_deductions)}</p>
            </div>
            <div className="rounded-lg border border-[#1E3A5F]/20 bg-sky-50/70 px-3 py-2">
              <p className="text-[11px] font-semibold text-[#1E3A5F]">إجمالي الحساب</p>
              <p className="num-ltr mt-0.5 text-sm font-bold text-[#1E3A5F]">{bal.formattedAbs}</p>
              <p className="text-[10px] font-semibold text-slate-600">{bal.formalCaption}</p>
            </div>
          </div>
        ) : null}

        <LedgerEntriesTable
          entries={ledgerQuery.data?.entries ?? []}
          confirmAction={confirmAction}
          isCancelling={cancelPayment.isPending}
          onSetConfirm={setConfirmAction}
          onCancelPayment={(id) => cancelPayment.mutate(id)}
        />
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
