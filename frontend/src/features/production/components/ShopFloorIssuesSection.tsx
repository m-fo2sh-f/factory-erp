import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { createIdempotencyKey, extractApiErrorMessage, extractApiFieldErrors } from '../../../shared/api/client'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { PaginationControls } from '../../../shared/components/PaginationControls'
import { focusFirstFieldError } from '../../../shared/utils/focusFirstError'
import { formatArabicDate, formatQty } from '../../../shared/utils/formatters'
import { isPositiveQty } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { ItemSearchSelect } from '../../catalog/components/ItemSearchSelect'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import {
  cancelShopFloorIssueRequest,
  createShopFloorIssueRequest,
  fetchShopFloorIssues,
} from '../api/productionApi'

export function ShopFloorIssuesSection() {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [page, setPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [issueDate, setIssueDate] = useState(todayIso())
  const [notes, setNotes] = useState('')
  const [rows, setRows] = useState([{ item_id: '', item_label: '', quantity: '' }])
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null)
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null)

  const listQuery = useQuery({
    queryKey: ['shop-floor-issues', factoryKey, page],
    queryFn: ({ signal }) => fetchShopFloorIssues(page, signal),
    enabled: Boolean(factoryKey),
  })

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['shop-floor-issues', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
    ])

  const createMutation = useMutation({
    mutationFn: () => {
      const payload = {
        issue_date: issueDate,
        notes: notes.trim() || null,
        items: rows.map((r) => ({ item_id: Number(r.item_id), quantity: r.quantity.trim() })),
      }
      const sig = JSON.stringify(payload)
      const key = submitKeyRef.current?.sig === sig ? submitKeyRef.current.key : createIdempotencyKey()
      submitKeyRef.current = { sig, key }
      return createShopFloorIssueRequest(payload, key)
    },
    onSuccess: async (saved) => {
      submitKeyRef.current = null
      await invalidate()
      setModalOpen(false)
      setBanner(`تم تسجيل إذن الصرف للصالة ${saved.issue_number}`)
    },
    onError: (err) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) submitKeyRef.current = null
      const extracted = extractApiFieldErrors(err)
      setFieldErrors(extracted)
      focusFirstFieldError(extracted, (k) => {
        if (k === 'issue_date') return 'issue_date'
        const m = /^items\.(\d+)\.(\w+)$/.exec(k)
        return m ? (m[2] === 'item_id' ? `iss_item_${m[1]}` : `iss_qty_${m[1]}`) : null
      })
      setFormError(extractApiErrorMessage(err, 'تعذر حفظ إذن الصرف'))
    },
  })

  const cancelKeysRef = useRef<Map<number, string>>(new Map())
  const cancelMutation = useMutation({
    mutationFn: (id: number) => {
      const existing = cancelKeysRef.current.get(id)
      const key = existing ?? createIdempotencyKey()
      if (!existing) cancelKeysRef.current.set(id, key)
      return cancelShopFloorIssueRequest(id, key)
    },
    onSuccess: async (cancelled, id) => {
      cancelKeysRef.current.delete(id)
      await invalidate()
      setErrorBanner(null)
      setBanner(`تم إلغاء إذن الصرف ${cancelled.issue_number} واسترجاع الكميات للمخزن`)
    },
    onError: (err, id) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) cancelKeysRef.current.delete(id)
      setErrorBanner(extractApiErrorMessage(err, 'تعذر إلغاء إذن الصرف'))
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setFieldErrors({})
    const errs: Record<string, string> = {}
    rows.forEach((r, idx) => {
      if (!r.item_id) errs[`items.${idx}.item_id`] = `يرجى اختيار الصنف في السطر رقم ${idx + 1}`
      if (!isPositiveQty(r.quantity)) errs[`items.${idx}.quantity`] = `الكمية المصروفة غير صالحة في السطر رقم ${idx + 1}`
    })
    const first = Object.values(errs)[0]
    if (first) {
      setFieldErrors(errs)
      setFormError(first)
      focusFirstFieldError(errs, (k) => {
        const m = /^items\.(\d+)\.(\w+)$/.exec(k)
        return m ? (m[2] === 'item_id' ? `iss_item_${m[1]}` : `iss_qty_${m[1]}`) : null
      })
      return
    }
    createMutation.mutate()
  }

  const issues = listQuery.data?.data ?? []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          اصرف الخيوط والمستهلكات بالشنطة أو الكرتونة مرة واحدة لصالة التشغيل بدل تسجيل كل بكرة.
        </p>
        <button
          type="button"
          onClick={() => {
            setIssueDate(todayIso())
            setNotes('')
            setRows([{ item_id: '', item_label: '', quantity: '' }])
            setFieldErrors({})
            setFormError(null)
            setModalOpen(true)
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
        >
          <Plus className="h-4 w-4" />
          <span>إذن صرف للصالة</span>
        </button>
      </div>

      {banner ? <AlertBanner variant="success" message={banner} /> : null}
      {errorBanner ? <AlertBanner variant="error" message={errorBanner} /> : null}

      {listQuery.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          <span>تعذر تحميل أذون الصرف للصالة — تحقق من الاتصال بالخادم.</span>
          <button type="button" onClick={() => void listQuery.refetch()} className="rounded border border-red-300 bg-white px-3 py-1 font-semibold text-red-800">
            إعادة المحاولة
          </button>
        </div>
      ) : listQuery.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          جاري تحميل أذون الصرف...
        </div>
      ) : issues.length === 0 ? (
        <EmptyState
          title="لا توجد أذون صرف للصالة بعد"
          description="سجل أول إذن صرف خيوط أو مستهلكات لصالة الشغل."
        />
      ) : (
        <>
          <div className="space-y-3">
            {issues.map((iss) => (
              <div key={iss.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="num-ltr font-bold text-slate-900">{iss.issue_number}</p>
                    <p className="text-xs text-slate-500">
                      <span className="num-ltr">{formatArabicDate(iss.issue_date)}</span>
                      {iss.notes ? ` • ${iss.notes}` : ''}
                    </p>
                  </div>
                  {iss.status === 'posted' ? (
                    confirmCancelId === iss.id ? (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={cancelMutation.isPending}
                          onClick={() => {
                            cancelMutation.mutate(iss.id)
                            setConfirmCancelId(null)
                          }}
                          className="min-h-9 rounded-lg bg-red-700 px-3 text-xs font-semibold text-white disabled:opacity-60"
                        >
                          تأكيد الإلغاء
                        </button>
                        <button
                          type="button"
                          disabled={cancelMutation.isPending}
                          onClick={() => setConfirmCancelId(null)}
                          className="min-h-9 rounded-lg border border-slate-300 px-2.5 text-xs font-semibold text-slate-700"
                        >
                          تراجع
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={cancelMutation.isPending}
                        onClick={() => setConfirmCancelId(iss.id)}
                        className="min-h-9 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        إلغاء الإذن
                      </button>
                    )
                  ) : (
                    <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                      ملغي
                    </span>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-700">
                  {iss.items.map((line) => (
                    <span key={line.id} className="rounded-md bg-slate-100 px-2.5 py-1">
                      {line.item_name}: <strong className="num-ltr">{formatQty(line.quantity)}</strong>{' '}
                      {line.item_unit ? ITEM_SHORT_UNIT_LABELS[line.item_unit] : ''}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <PaginationControls meta={listQuery.data?.meta} onPageChange={setPage} />
        </>
      )}

      {modalOpen ? (
        <ModalDialog
          title="إذن صرف مجمّع للصالة"
          hasUnsavedChanges={Boolean(notes.trim() || rows.some((r) => r.item_id || r.quantity.trim()))}
          isSaving={createMutation.isPending}
          onClose={() => setModalOpen(false)}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError ? <AlertBanner variant="error" message={formError} /> : null}
            <TextInputField id="issue_date" label="تاريخ الصرف" type="date" dir="ltr" value={issueDate} onChange={setIssueDate} error={fieldErrors.issue_date} />
            <div className="space-y-2">
              {rows.map((row, idx) => (
                <div key={idx} className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <div className="flex-1">
                    <ItemSearchSelect
                      id={`iss_item_${idx}`}
                      label={`الصنف #${idx + 1}`}
                      excludeType="finished"
                      selectedId={row.item_id}
                      initialLabel={row.item_label}
                      disabled={createMutation.isPending}
                      error={fieldErrors[`items.${idx}.item_id`]}
                      onSelect={(val, item) =>
                        setRows((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? { ...r, item_id: val, item_label: item ? `${item.name} (${ITEM_SHORT_UNIT_LABELS[item.unit]})` : '' }
                              : r,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="w-28">
                    <TextInputField
                      id={`iss_qty_${idx}`}
                      label="الكمية"
                      compact
                      inputMode="decimal"
                      dir="auto"
                      value={row.quantity}
                      error={fieldErrors[`items.${idx}.quantity`]}
                      onChange={(val) => setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: val } : r)))}
                    />
                  </div>
                  {rows.length > 1 ? (
                    <button
                      type="button"
                      disabled={createMutation.isPending}
                      aria-label="حذف السطر"
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="mt-5 flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              ))}
              <button
                type="button"
                onClick={() => setRows((prev) => [...prev, { item_id: '', item_label: '', quantity: '' }])}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-700"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة صنف آخر</span>
              </button>
            </div>
            <TextAreaField id="issue_notes" label="ملاحظات (اختياري)" value={notes} onChange={setNotes} />
            <ModalFormActions onCancel={() => setModalOpen(false)} isSaving={createMutation.isPending} saveLabel="حفظ إذن الصرف" />
          </form>
        </ModalDialog>
      ) : null}
    </div>
  )
}
