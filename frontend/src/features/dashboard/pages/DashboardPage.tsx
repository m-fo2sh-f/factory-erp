import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { AlertTriangle, EyeOff, Lock } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { apiClient, createIdempotencyKey, extractApiErrorMessage } from '../../../shared/api/client'
import type { ApiEnvelope } from '../../../shared/api/types'
import { TextInputField } from '../../../shared/components/FormField'
import { PageHeader } from '../../../shared/components/PageHeader'
import { formatQtyForUnit } from '../../../shared/utils/dozenDisplay'
import { formatMoney } from '../../../shared/utils/formatters'
import { useAuth } from '../../auth/hooks/useAuth'
import { ITEM_SHORT_UNIT_LABELS, type ItemUnit } from '../../catalog/types'
import { todayIso } from '../../purchases/utils/purchaseCalculations'
import { DashboardPendingCheques, type DashboardPendingCheque } from '../components/DashboardPendingCheques'
import { DashboardTopParties, type TopPartyRow } from '../components/DashboardTopParties'

interface DashboardOverview {
  low_stock_items: { id: number; name: string; unit: ItemUnit; current_stock: string; min_stock: string }[]
  pending_cheques: DashboardPendingCheque[]
  top_creditors: TopPartyRow[]
  top_debtors: TopPartyRow[]
}

interface AnalyticsSummary extends DashboardOverview {
  from: string
  to: string
  net_sales: string
  net_purchases: string
  expenses: string
  cogs: string
  gross_profit: string
  net_profit: string
  receivables: string
  payables: string
}

function monthStartIso(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
}

function weekStartIso(): string {
  const now = new Date()
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function DashboardPage() {
  const { factoryKey } = useAuth()
  return <DashboardPageContent key={factoryKey} factoryKey={factoryKey} />
}

function DashboardPageContent({ factoryKey }: { factoryKey: string }) {
  const queryClient = useQueryClient()
  const [from, setFrom] = useState(monthStartIso())
  const [to, setTo] = useState(todayIso())
  // In-memory ONLY (NEVER stored in localStorage/sessionStorage): reset automatically on refresh, logout, or factory switch via key={factoryKey}
  const [unlockToken, setUnlockToken] = useState<string | null>(null)
  const [unlockPassword, setUnlockPassword] = useState('')
  const [unlockError, setUnlockError] = useState<string | null>(null)
  const activeUnlockToken = unlockToken
  const [chequeMsg, setChequeMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [confirmCheque, setConfirmCheque] = useState<{ kind: 'clear' | 'bounce'; id: number } | null>(null)
  const chequeKeyRef = useRef<Map<string, string>>(new Map())
  const getChequeKey = (action: string, id: number): string => {
    const k = `${action}:${id}`
    const existing = chequeKeyRef.current.get(k)
    if (existing) return existing
    const created = createIdempotencyKey()
    chequeKeyRef.current.set(k, created)
    return created
  }

  const unlockMutation = useMutation({
    mutationFn: async (password: string) => {
      const res = await apiClient.post<ApiEnvelope<{ unlocked: boolean; unlock_token: string }>>(
        '/analytics/unlock',
        { password },
      )
      return res.data.data
    },
    onSuccess: (res) => {
      setUnlockPassword('')
      setUnlockError(null)
      setUnlockToken(res.unlock_token)
    },
    onError: (err) => {
      setUnlockToken(null)
      setUnlockError(extractApiErrorMessage(err, 'كلمة المرور غير صحيحة — ستبقى الإحصائيات مخفية'))
    },
  })

  const lockAnalytics = () => {
    setUnlockToken(null)
    setUnlockPassword('')
    setUnlockError(null)
    queryClient.removeQueries({ queryKey: ['analytics', factoryKey] })
  }

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview', factoryKey],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get<ApiEnvelope<DashboardOverview>>('/analytics/overview', { signal })
      return res.data.data
    },
    enabled: Boolean(factoryKey),
    retry: false,
  })

  const query = useQuery({
    queryKey: ['analytics', factoryKey, from, to],
    queryFn: async ({ signal }) => {
      try {
        const res = await apiClient.get<ApiEnvelope<AnalyticsSummary>>('/analytics/summary', {
          params: { from, to },
          headers: activeUnlockToken ? { 'X-Analytics-Unlock': activeUnlockToken } : undefined,
          signal,
        })
        return res.data.data
      } catch (err) {
        if (axios.isAxiosError(err) && err.response?.status === 403) {
          setUnlockToken(null)
          setUnlockError('انتهت صلاحية فتح الإحصائيات — أدخل كلمة مرور حسابك مرة أخرى')
          queryClient.removeQueries({ queryKey: ['analytics', factoryKey] })
        }
        throw err
      }
    },
    enabled: Boolean(factoryKey && activeUnlockToken),
    retry: false,
  })

  const handleUnlockSubmit = (e: FormEvent) => {
    e.preventDefault()
    setUnlockError(null)
    if (!unlockPassword) {
      setUnlockError('يرجى إدخال كلمة مرور حسابك لإظهار الإحصائيات')
      return
    }
    unlockMutation.mutate(unlockPassword)
  }

  const refreshAll = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['analytics-overview', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
      queryClient.invalidateQueries({ queryKey: ['payments', factoryKey] }),
    ])

  const clearCheque = useMutation({
    mutationFn: (id: number) =>
      apiClient.post(`/payments/${id}/clear`, undefined, {
        headers: { 'Idempotency-Key': getChequeKey('clear', id) },
      }),
    onSuccess: async (_res, id) => {
      chequeKeyRef.current.delete(`clear:${id}`)
      setConfirmCheque(null)
      setChequeMsg({ type: 'success', text: 'تم تأكيد تحصيل الشيك وتحديث الأرصدة' })
      await refreshAll()
    },
    onError: (err, id) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) chequeKeyRef.current.delete(`clear:${id}`)
      setConfirmCheque(null)
      setChequeMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تأكيد تحصيل الشيك') })
    },
  })

  const bounceCheque = useMutation({
    mutationFn: (id: number) =>
      apiClient.post(`/payments/${id}/bounce`, undefined, {
        headers: { 'Idempotency-Key': getChequeKey('bounce', id) },
      }),
    onSuccess: async (_res, id) => {
      chequeKeyRef.current.delete(`bounce:${id}`)
      setConfirmCheque(null)
      setChequeMsg({ type: 'success', text: 'تم تسجيل ارتداد الشيك' })
      await refreshAll()
    },
    onError: (err, id) => {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) chequeKeyRef.current.delete(`bounce:${id}`)
      setConfirmCheque(null)
      setChequeMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تسجيل ارتداد الشيك') })
    },
  })

  const data = query.data
  const overview = overviewQuery.data
  const netProfitNeg = (data?.net_profit ?? '0').startsWith('-')
  const receivablesNeg = (data?.receivables ?? '0').startsWith('-')
  const payablesNeg = (data?.payables ?? '0').startsWith('-')

  return (
    <div className="space-y-6">
      <PageHeader
        title="الرئيسية والإحصائيات"
        description="الأرقام المالية الإجمالية محمية بكلمة المرور، وباقي متابعة المصنع متاحة دائماً."
        actions={
          activeUnlockToken ? (
            <button
              type="button"
              onClick={lockAnalytics}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span>إخفاء الإحصائيات</span>
            </button>
          ) : null
        }
      />

      {!activeUnlockToken ? (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1E3A5F]/10 text-[#1E3A5F]">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">الإحصائيات محمية بكلمة المرور</h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  المبيعات والمشتريات والمصروفات وصافي الربح وصافي أرصدة التجار والموردين مخفية حالياً. أدخل كلمة مرور حسابك لإظهارها في هذه الجلسة فقط.
                </p>
              </div>
            </div>

            <form onSubmit={handleUnlockSubmit} className="flex w-full flex-col gap-2 sm:flex-row sm:items-start lg:w-auto lg:min-w-[420px]">
              <div className="flex-1">
                <TextInputField
                  id="analytics_unlock_password"
                  label="كلمة مرور حسابك"
                  type="password"
                  compact
                  dir="ltr"
                  value={unlockPassword}
                  onChange={(val) => {
                    setUnlockPassword(val)
                    setUnlockError(null)
                  }}
                  placeholder="••••••••"
                  error={unlockError ?? undefined}
                />
              </div>
              <div className="flex gap-2 sm:pt-[22px]">
                <button
                  type="submit"
                  disabled={unlockMutation.isPending}
                  className="min-h-10 rounded-lg bg-[#1E3A5F] px-4 text-xs font-semibold text-white hover:bg-[#162D4A] disabled:opacity-60"
                >
                  {unlockMutation.isPending ? 'جاري التحقق...' : 'إظهار الإحصائيات'}
                </button>
                <button
                  type="button"
                  disabled={unlockMutation.isPending}
                  onClick={() => {
                    setUnlockPassword('')
                    setUnlockError(null)
                  }}
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
          {unlockError ? (
            <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-900">
              {unlockError}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-end">
            <div className="grid flex-1 grid-cols-2 gap-3 sm:max-w-md">
              <TextInputField id="an_from" label="من تاريخ" type="date" compact dir="ltr" value={from} onChange={setFrom} />
              <TextInputField id="an_to" label="إلى تاريخ" type="date" compact dir="ltr" value={to} onChange={setTo} />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const t = todayIso()
                  setFrom(t)
                  setTo(t)
                }}
                className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                اليوم
              </button>
              <button
                type="button"
                onClick={() => {
                  setFrom(weekStartIso())
                  setTo(todayIso())
                }}
                className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                آخر 7 أيام
              </button>
              <button
                type="button"
                onClick={() => {
                  setFrom(monthStartIso())
                  setTo(todayIso())
                }}
                className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                هذا الشهر
              </button>
            </div>
          </div>

          {query.isError ? (
            <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-5 text-center">
              <p className="text-sm font-semibold text-red-900">
                تعذر تحميل الإحصائيات من الكمبيوتر الرئيسي للمصنع — لم تُعرض أصفار وهمية لحماية دقة الأرقام.
              </p>
              <button
                type="button"
                onClick={() => void query.refetch()}
                className="min-h-10 rounded-lg border border-red-300 bg-white px-4 text-xs font-semibold text-red-800 hover:bg-red-100"
              >
                إعادة المحاولة
              </button>
            </div>
          ) : query.isLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="جاري تحميل الإحصائيات">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="animate-pulse rounded-xl border border-slate-200 bg-white p-4">
                  <div className="h-3 w-36 rounded bg-slate-200" />
                  <div className="mt-3 h-7 w-28 rounded bg-slate-200" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-600">صافي المبيعات (بعد المرتجعات)</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  <span className="num-ltr">{formatMoney(data?.net_sales ?? '0.00')}</span> <span className="text-xs font-medium text-slate-500">جنيه</span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-600">صافي المشتريات (بعد المرتجعات)</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  <span className="num-ltr">{formatMoney(data?.net_purchases ?? '0.00')}</span> <span className="text-xs font-medium text-slate-500">جنيه</span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-600">المصروفات اليومية والرواتب</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  <span className="num-ltr">{formatMoney(data?.expenses ?? '0.00')}</span> <span className="text-xs font-medium text-slate-500">جنيه</span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-600">صافي الربح التقديري للفترة</p>
                <p className={`mt-1 text-2xl font-bold ${netProfitNeg ? 'text-red-700' : 'text-emerald-800'}`}>
                  {netProfitNeg ? '− ' : ''}
                  <span className="num-ltr">{formatMoney((data?.net_profit ?? '0.00').replace(/^-/, ''))}</span> <span className="text-xs font-medium text-slate-500">جنيه</span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-600">صافي أرصدة التجار</p>
                <p className={`mt-1 text-2xl font-bold ${receivablesNeg ? 'text-red-700' : 'text-[#1E3A5F]'}`}>
                  <span className="num-ltr">{formatMoney(data?.receivables ?? '0.00')}</span> <span className="text-xs font-medium text-slate-500">جنيه</span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-600">صافي أرصدة الموردين</p>
                <p className={`mt-1 text-2xl font-bold ${payablesNeg ? 'text-emerald-800' : 'text-amber-800'}`}>
                  <span className="num-ltr">{formatMoney(data?.payables ?? '0.00')}</span> <span className="text-xs font-medium text-slate-500">جنيه</span>
                </p>
              </div>
            </div>
          )}
        </>
      )}

      {overviewQuery.isError ? (
        <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-center">
          <p className="text-xs font-semibold text-red-900">
            تعذر تحميل تنبيهات النواقص والشيكات وأعلى الحسابات.
          </p>
          <button
            type="button"
            onClick={() => void overviewQuery.refetch()}
            className="min-h-9 rounded-lg border border-red-300 bg-white px-3 text-xs font-semibold text-red-800 hover:bg-red-100"
          >
            إعادة تحميل التنبيهات
          </button>
        </div>
      ) : overview ? (
        <>
          <DashboardTopParties topDebtors={overview.top_debtors} topCreditors={overview.top_creditors} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                <span>تنبيهات النواقص بالمخزن</span>
              </h2>
              {overview.low_stock_items.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">ممتاز — لا توجد أصناف وصلت للحد الأدنى حالياً.</p>
              ) : (
                <div className="mt-3 space-y-2 text-xs">
                  {overview.low_stock_items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
                      <span className="font-semibold">{item.name}</span>
                      <span>
                        <strong>{formatQtyForUnit(item.current_stock, item.unit, ITEM_SHORT_UNIT_LABELS[item.unit])}</strong> /{' '}
                        {formatQtyForUnit(item.min_stock, item.unit, ITEM_SHORT_UNIT_LABELS[item.unit])}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <DashboardPendingCheques
              cheques={overview.pending_cheques}
              chequeMsg={chequeMsg}
              confirmCheque={confirmCheque}
              isClearing={clearCheque.isPending}
              isBouncing={bounceCheque.isPending}
              onSetConfirm={setConfirmCheque}
              onClear={(id) => clearCheque.mutate(id)}
              onBounce={(id) => bounceCheque.mutate(id)}
            />
          </div>
        </>
      ) : null}
    </div>
  )
}
