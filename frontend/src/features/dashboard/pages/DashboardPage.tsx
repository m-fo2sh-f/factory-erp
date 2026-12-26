import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Clock } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiClient, extractApiErrorMessage } from '../../../shared/api/client'
import type { ApiEnvelope } from '../../../shared/api/types'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextInputField } from '../../../shared/components/FormField'
import { PageHeader } from '../../../shared/components/PageHeader'
import { formatQtyForUnit } from '../../../shared/utils/dozenDisplay'
import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'
import { useAuth } from '../../auth/hooks/useAuth'
import { ITEM_SHORT_UNIT_LABELS, type ItemUnit } from '../../catalog/types'
import { todayIso } from '../../purchases/utils/purchaseCalculations'

interface TopPartyRow {
  id: number
  name: string
  phone: string | null
  current_balance: string
}

interface AnalyticsSummary {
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
  trader_advances?: string
  supplier_advances?: string
  sales_discounts?: string
  shop_floor_issues_cost?: string
  stock_shrinkage_cost?: string
  low_stock_items: { id: number; name: string; unit: ItemUnit; current_stock: string; min_stock: string }[]
  pending_cheques: {
    id: number
    party_name: string
    party_type: 'supplier' | 'trader'
    amount: string
    cheque_number: string | null
    due_date: string | null
  }[]
  top_creditors: TopPartyRow[]
  top_debtors: TopPartyRow[]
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
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [from, setFrom] = useState(monthStartIso())
  const [to, setTo] = useState(todayIso())
  const [chequeMsg, setChequeMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [confirmCheque, setConfirmCheque] = useState<{ kind: 'clear' | 'bounce'; id: number } | null>(null)

  const query = useQuery({
    queryKey: ['analytics', factoryKey, from, to],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get<ApiEnvelope<AnalyticsSummary>>('/analytics/summary', {
        params: { from, to },
        signal,
      })
      return res.data.data
    },
    enabled: Boolean(factoryKey),
  })

  const clearCheque = useMutation({
    mutationFn: (id: number) => apiClient.post(`/payments/${id}/clear`),
    onSuccess: async () => {
      setConfirmCheque(null)
      setChequeMsg({ type: 'success', text: 'تم تأكيد تحصيل الشيك وتحديث الأرصدة' })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['payments', factoryKey] }),
      ])
    },
    onError: (err) => {
      setConfirmCheque(null)
      setChequeMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تأكيد تحصيل الشيك') })
    },
  })

  const bounceCheque = useMutation({
    mutationFn: (id: number) => apiClient.post(`/payments/${id}/bounce`),
    onSuccess: async () => {
      setConfirmCheque(null)
      setChequeMsg({ type: 'success', text: 'تم تسجيل ارتداد الشيك' })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['payments', factoryKey] }),
      ])
    },
    onError: (err) => {
      setConfirmCheque(null)
      setChequeMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر تسجيل ارتداد الشيك') })
    },
  })

  const data = query.data
  const netProfitNeg = (data?.net_profit ?? '0').startsWith('-')

  return (
    <div className="space-y-6">
      <PageHeader
        title="الرئيسية والإحصائيات"
        description="ملخص المبيعات والمشتريات والمصروفات وصافي الربح والأرصدة وتنبيهات المخزن والشيكات."
      />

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
              <span className="num-ltr">{formatMoney(data?.net_sales ?? '0.00')}</span>{' '}
              <span className="text-xs font-medium text-slate-500">جنيه</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-600">صافي المشتريات (بعد المرتجعات)</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              <span className="num-ltr">{formatMoney(data?.net_purchases ?? '0.00')}</span>{' '}
              <span className="text-xs font-medium text-slate-500">جنيه</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-600">المصروفات اليومية والرواتب</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              <span className="num-ltr">{formatMoney(data?.expenses ?? '0.00')}</span>{' '}
              <span className="text-xs font-medium text-slate-500">جنيه</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-600">صافي الربح التقديري للفترة</p>
            <p className={`mt-1 text-2xl font-bold ${netProfitNeg ? 'text-red-700' : 'text-emerald-800'}`}>
              {netProfitNeg ? '− ' : ''}
              <span className="num-ltr">{formatMoney((data?.net_profit ?? '0.00').replace(/^-/, ''))}</span>{' '}
              <span className="text-xs font-medium text-slate-500">جنيه</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-600">لينا بره عند التجار</p>
            <p className="mt-1 text-2xl font-bold text-[#1E3A5F]">
              <span className="num-ltr">{formatMoney(data?.receivables ?? '0.00')}</span>{' '}
              <span className="text-xs font-medium text-slate-500">جنيه</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-600">علينا للموردين</p>
            <p className="mt-1 text-2xl font-bold text-amber-800">
              <span className="num-ltr">{formatMoney(data?.payables ?? '0.00')}</span>{' '}
              <span className="text-xs font-medium text-slate-500">جنيه</span>
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ArrowDownLeft className="h-4 w-4 text-[#1E3A5F]" />
              <span>أكثر 5 تجار عليهم فلوس لينا</span>
            </h2>
            <Link to="/parties" className="text-xs font-semibold text-[#1E3A5F] hover:underline">
              عرض الكل
            </Link>
          </div>
          {(data?.top_debtors ?? []).length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">لا توجد مديونيات مستحقة عند التجار حالياً.</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 text-xs">
              {(data?.top_debtors ?? []).map((trader, idx) => (
                <div key={trader.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="num-ltr flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-50 text-[11px] font-bold text-[#1E3A5F]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{trader.name}</p>
                      {trader.phone ? (
                        <p className="num-ltr text-right text-[11px] text-slate-500">{trader.phone}</p>
                      ) : null}
                    </div>
                  </div>
                  <span className="shrink-0 font-bold text-[#1E3A5F]">
                    <span className="num-ltr">{formatMoney(trader.current_balance)}</span> جنيه
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ArrowUpRight className="h-4 w-4 text-amber-700" />
              <span>أكثر 5 موردين علينا ليهم فلوس</span>
            </h2>
            <Link to="/parties" className="text-xs font-semibold text-amber-800 hover:underline">
              عرض الكل
            </Link>
          </div>
          {(data?.top_creditors ?? []).length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">ممتاز — لا توجد مستحقات معلقة للموردين حالياً.</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 text-xs">
              {(data?.top_creditors ?? []).map((supplier, idx) => (
                <div key={supplier.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="num-ltr flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-50 text-[11px] font-bold text-amber-800">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{supplier.name}</p>
                      {supplier.phone ? (
                        <p className="num-ltr text-right text-[11px] text-slate-500">{supplier.phone}</p>
                      ) : null}
                    </div>
                  </div>
                  <span className="shrink-0 font-bold text-amber-800">
                    <span className="num-ltr">{formatMoney(supplier.current_balance)}</span> جنيه
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            <span>تنبيهات النواقص بالمخزن</span>
          </h2>
          {(data?.low_stock_items ?? []).length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">ممتاز — لا توجد أصناف وصلت للحد الأدنى حالياً.</p>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              {(data?.low_stock_items ?? []).map((item) => (
                <div key={item.id} className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
                  <span className="font-semibold">{item.name}</span>
                  <span>
                    <strong>
                      {formatQtyForUnit(item.current_stock, item.unit, ITEM_SHORT_UNIT_LABELS[item.unit])}
                    </strong>{' '}
                    / {formatQtyForUnit(item.min_stock, item.unit, ITEM_SHORT_UNIT_LABELS[item.unit])}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Clock className="h-4 w-4 text-[#1E3A5F]" />
            <span>شيكات آجلة معلقة</span>
          </h2>
          {chequeMsg ? <div className="mt-2"><AlertBanner variant={chequeMsg.type} message={chequeMsg.text} /></div> : null}
          {(data?.pending_cheques ?? []).length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">لا توجد شيكات آجلة معلقة حالياً.</p>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              {(data?.pending_cheques ?? []).map((chq) => (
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
                          disabled={clearCheque.isPending}
                          onClick={() => clearCheque.mutate(chq.id)}
                          className="min-h-8 rounded-md bg-emerald-700 px-2.5 font-semibold text-white disabled:opacity-60"
                        >
                          تأكيد نهائي
                        </button>
                        <button
                          type="button"
                          disabled={clearCheque.isPending}
                          onClick={() => setConfirmCheque(null)}
                          className="min-h-8 rounded-md border border-slate-300 px-2 font-semibold text-slate-700"
                        >
                          تراجع
                        </button>
                      </>
                    ) : confirmCheque?.kind === 'bounce' && confirmCheque.id === chq.id ? (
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
                          onClick={() => setConfirmCheque(null)}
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
                          onClick={() => setConfirmCheque({ kind: 'clear', id: chq.id })}
                          className="min-h-8 rounded-md bg-emerald-700 px-2.5 font-semibold text-white disabled:opacity-60"
                        >
                          {chq.party_type === 'trader' ? 'تأكيد التحصيل' : 'تأكيد الصرف'}
                        </button>
                        <button
                          type="button"
                          disabled={clearCheque.isPending || bounceCheque.isPending}
                          onClick={() => setConfirmCheque({ kind: 'bounce', id: chq.id })}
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
      </div>
    </div>
  )
}
