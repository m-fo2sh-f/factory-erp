import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import {
  apiClient,
  createIdempotencyKey,
  extractApiErrorMessage,
  extractApiFieldErrors,
} from '../../../shared/api/client'
import type { PaginatedWithSummaryEnvelope } from '../../../shared/api/types'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { EmptyState } from '../../../shared/components/EmptyState'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { PageHeader } from '../../../shared/components/PageHeader'
import { SelectField } from '../../../shared/components/SelectField'
import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'
import { focusFirstFieldError } from '../../../shared/utils/focusFirstError'
import { isPositiveMoney, normalizeDigitsToAscii } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { todayIso } from '../../purchases/utils/purchaseCalculations'

type ExpenseCategory = 'salaries' | 'electricity' | 'rent' | 'transport' | 'maintenance' | 'other'

const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  salaries: 'رواتب وعمالة',
  electricity: 'كهرباء ومياه',
  rent: 'إيجار',
  transport: 'نقل ومشال',
  maintenance: 'صيانة ماكينات',
  other: 'نثريات وأخرى',
}

interface ExpenseRow {
  id: number
  expense_number: string
  expense_date: string
  category: ExpenseCategory
  description: string
  amount: string
  status: 'posted' | 'cancelled'
  notes: string | null
}

export function ExpensesPage() {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [modalOpen, setModalOpen] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [filterCat, setFilterCat] = useState('')
  const [filterFrom, setFilterFrom] = useState('')
  const [filterTo, setFilterTo] = useState('')
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null)
  const [expenseDate, setExpenseDate] = useState(todayIso())
  const [category, setCategory] = useState<ExpenseCategory>('salaries')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null)
  const cancelKeysRef = useRef<Map<number, string>>(new Map())

  const query = useQuery({
    queryKey: ['expenses', factoryKey, filterCat, filterFrom, filterTo],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get<
        PaginatedWithSummaryEnvelope<ExpenseRow, { total_posted_amount: string }>
      >('/expenses', {
        params: {
          per_page: 50,
          category: filterCat || undefined,
          from: filterFrom || undefined,
          to: filterTo || undefined,
        },
        signal,
      })
      return res.data
    },
    enabled: Boolean(factoryKey),
  })

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['expenses', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
    ])

  const createMutation = useMutation({
    mutationFn: () => {
      const normalizedAmount = normalizeDigitsToAscii(amount).trim()
      const payload = {
        expense_date: expenseDate,
        category,
        description: description.trim(),
        amount: normalizedAmount,
        notes: notes.trim() || null,
      }
      const sig = JSON.stringify(payload)
      const key = submitKeyRef.current?.sig === sig ? submitKeyRef.current.key : createIdempotencyKey()
      submitKeyRef.current = { sig, key }
      return apiClient.post('/expenses', payload, { headers: { 'Idempotency-Key': key } })
    },
    onSuccess: async () => {
      submitKeyRef.current = null
      await invalidate()
      setModalOpen(false)
      setBanner('تم تسجيل المصروف بنجاح')
    },
    onError: (err) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) submitKeyRef.current = null
      const serverErrors = extractApiFieldErrors(err)
      if (Object.keys(serverErrors).length > 0) {
        setFieldErrors(serverErrors)
        focusFirstFieldError(serverErrors, (key) => {
          const map: Record<string, string> = {
            expense_date: 'exp_date',
            category: 'exp_cat',
            description: 'exp_desc',
            amount: 'exp_amount',
          }
          return map[key] ?? null
        })
      }
      setFormError(extractApiErrorMessage(err, 'تعذر حفظ المصروف'))
    },
  })

  const cancelMutation = useMutation({
    mutationFn: (id: number) => {
      const existing = cancelKeysRef.current.get(id)
      const key = existing ?? createIdempotencyKey()
      if (!existing) cancelKeysRef.current.set(id, key)
      return apiClient.post(`/expenses/${id}/cancel`, undefined, {
        headers: { 'Idempotency-Key': key },
      })
    },
    onSuccess: async (_res, id) => {
      cancelKeysRef.current.delete(id)
      setConfirmCancelId(null)
      setErrorBanner(null)
      await invalidate()
      setBanner('تم إلغاء المصروف بنجاح')
    },
    onError: (err, id) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) cancelKeysRef.current.delete(id)
      setConfirmCancelId(null)
      setErrorBanner(extractApiErrorMessage(err, 'تعذر إلغاء المصروف'))
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const nextErrors: Record<string, string> = {}
    if (!expenseDate.trim()) nextErrors.expense_date = 'يرجى تحديد تاريخ المصروف'
    if (!description.trim()) nextErrors.description = 'يرجى كتابة بيان المصروف'
    if (!isPositiveMoney(normalizeDigitsToAscii(amount))) {
      nextErrors.amount = 'يرجى إدخال مبلغ صحيح أكبر من صفر (بحد أقصى خانتين عشريتين)'
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      setFormError(Object.values(nextErrors)[0] ?? null)
      focusFirstFieldError(nextErrors, (key) => {
        const map: Record<string, string> = {
          expense_date: 'exp_date',
          description: 'exp_desc',
          amount: 'exp_amount',
        }
        return map[key] ?? null
      })
      return
    }
    setFieldErrors({})
    createMutation.mutate()
  }

  const rows = query.data?.data ?? []

  return (
    <div className="space-y-5">
      <PageHeader
        title="المصروفات اليومية والرواتب"
        description="تسجيل مصاريف العمالة والكهرباء والإيجار والنقل والصيانة لتظهر في صافي الربح."
        actions={
          <button
            type="button"
            onClick={() => {
              setExpenseDate(todayIso())
              setDescription('')
              setAmount('')
              setNotes('')
              setFormError(null)
              setFieldErrors({})
              setModalOpen(true)
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#162D4A]"
          >
            <Plus className="h-4 w-4" />
            <span>تسجيل مصروف</span>
          </button>
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-xs font-medium text-slate-600">إجمالي المصروفات المعتمدة</p>
        {query.isError ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
            <span>تعذر تحميل المصروفات — لم تُعرض أصفار وهمية.</span>
            <button type="button" onClick={() => void query.refetch()} className="rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800">
              إعادة المحاولة
            </button>
          </div>
        ) : (
          <p className="mt-1 text-xl font-bold text-slate-900">
            <span className="num-ltr">{formatMoney(query.data?.summary?.total_posted_amount ?? '0.00')}</span>{' '}
            <span className="text-xs font-medium text-slate-500">جنيه</span>
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <SelectField
          id="exp_filter_cat"
          label="تصفية حسب البند"
          compact
          value={filterCat}
          onChange={setFilterCat}
          options={[
            { value: '', label: 'كل البنود' },
            ...(Object.entries(CATEGORY_LABELS) as [ExpenseCategory, string][]).map(([value, label]) => ({
              value,
              label,
            })),
          ]}
        />
        <TextInputField id="exp_filter_from" label="من تاريخ" type="date" compact dir="ltr" value={filterFrom} onChange={setFilterFrom} />
        <TextInputField id="exp_filter_to" label="إلى تاريخ" type="date" compact dir="ltr" value={filterTo} onChange={setFilterTo} />
      </div>

      {banner ? <AlertBanner variant="success" message={banner} /> : null}
      {errorBanner ? <AlertBanner variant="error" message={errorBanner} /> : null}

      {query.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          <span>تعذر تحميل سجل المصروفات — تحقق من الاتصال بالخادم.</span>
          <button type="button" onClick={() => void query.refetch()} className="rounded border border-red-300 bg-white px-3 py-1 font-semibold text-red-800">
            إعادة المحاولة
          </button>
        </div>
      ) : query.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          جاري تحميل المصروفات...
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="لا توجد مصروفات مسجلة بعد"
          description="سجل الرواتب والكهرباء والنقل ليحسب البرنامج صافي الربح الحقيقي."
        />
      ) : (
        <div className="space-y-2.5">
          {rows.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
              <div>
                <p className="font-bold text-slate-900">{e.description}</p>
                <p className="text-xs text-slate-500">
                  {CATEGORY_LABELS[e.category]} • <span className="num-ltr">{formatArabicDate(e.expense_date)}</span>
                </p>
              </div>
              <div className="flex items-center gap-3">
                <p className="font-bold text-slate-900">
                  <span className="num-ltr">{formatMoney(e.amount)}</span> جنيه
                </p>
                {e.status === 'posted' ? (
                  confirmCancelId === e.id ? (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={cancelMutation.isPending}
                        onClick={() => cancelMutation.mutate(e.id)}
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
                      onClick={() => setConfirmCancelId(e.id)}
                      className="min-h-9 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                    >
                      إلغاء
                    </button>
                  )
                ) : (
                  <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                    ملغي
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen ? (
        <ModalDialog
          title="تسجيل مصروف جديد"
          hasUnsavedChanges={Boolean(description.trim() || amount.trim() || notes.trim())}
          isSaving={createMutation.isPending}
          onClose={() => setModalOpen(false)}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError ? <AlertBanner variant="error" message={formError} /> : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SelectField
                id="exp_cat"
                label="البند"
                value={category}
                onChange={(v) => setCategory(v as ExpenseCategory)}
                options={(Object.entries(CATEGORY_LABELS) as [ExpenseCategory, string][]).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
              <TextInputField
                id="exp_date"
                label="التاريخ"
                type="date"
                dir="ltr"
                value={expenseDate}
                error={fieldErrors.expense_date}
                onChange={(v) => {
                  setExpenseDate(v)
                  setFieldErrors((prev) => ({ ...prev, expense_date: '' }))
                }}
              />
            </div>
            <TextInputField
              id="exp_desc"
              label="البيان"
              value={description}
              error={fieldErrors.description}
              onChange={(v) => {
                setDescription(v)
                setFieldErrors((prev) => ({ ...prev, description: '' }))
              }}
              placeholder="مثال: يومية عمال التقفيل"
            />
            <TextInputField
              id="exp_amount"
              label="المبلغ (جنيه)"
              inputMode="decimal"
              dir="auto"
              value={amount}
              error={fieldErrors.amount}
              onChange={(v) => {
                setAmount(v)
                setFieldErrors((prev) => ({ ...prev, amount: '' }))
              }}
            />
            <TextAreaField id="exp_notes" label="ملاحظات (اختياري)" value={notes} onChange={setNotes} />
            <ModalFormActions onCancel={() => setModalOpen(false)} isSaving={createMutation.isPending} saveLabel="حفظ المصروف" />
          </form>
        </ModalDialog>
      ) : null}
    </div>
  )
}
