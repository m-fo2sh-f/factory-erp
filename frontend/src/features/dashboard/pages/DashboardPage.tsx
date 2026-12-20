import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Clock } from 'lucide-react'
import { useState } from 'react'
import { apiClient } from '../../../shared/api/client'
import type { ApiEnvelope } from '../../../shared/api/types'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextInputField } from '../../../shared/components/FormField'
import { PageHeader } from '../../../shared/components/PageHeader'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { useAuth } from '../../auth/hooks/useAuth'
import { ITEM_SHORT_UNIT_LABELS, type ItemUnit } from '../../catalog/types'
import { todayIso } from '../../purchases/utils/purchaseCalculations'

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
  low_stock_items: { id: number; name: string; unit: ItemUnit; current_stock: string; min_stock: string }[]
  pending_cheques: { id: number; party_name: string; amount: string; cheque_number: string | null; due_date: string | null }[]
}

function monthStartIso(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
}

export function DashboardPage() {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [from, setFrom] = useState(monthStartIso())
  const [to, setTo] = useState(todayIso())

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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
        queryClient.invalidateQueries({ queryKey: ['payments', factoryKey] }),
      ])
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
        <AlertBanner variant="error" message="تعذر تحميل الإحصائيات من الكمبيوتر الرئيسي للمصنع" />
      ) : null}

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
                    <strong className="num-ltr">{formatQty(item.current_stock)}</strong> / {formatQty(item.min_stock)}{' '}
                    {ITEM_SHORT_UNIT_LABELS[item.unit]}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Clock className="h-4 w-4 text-[#1E3A5F]" />
            <span>شيكات آجلة منتظرة للتحصيل</span>
          </h2>
          {(data?.pending_cheques ?? []).length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">لا توجد شيكات آجلة معلقة حالياً.</p>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              {(data?.pending_cheques ?? []).map((chq) => (
                <div key={chq.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                  <div>
                    <p className="font-semibold text-slate-900">{chq.party_name}</p>
                    <p className="text-slate-600">
                      <span className="num-ltr">{formatMoney(chq.amount)}</span> جنيه
                      {chq.due_date ? ` • يستحق ${formatArabicDate(chq.due_date)}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => clearCheque.mutate(chq.id)}
                    className="min-h-8 rounded-md bg-emerald-700 px-2.5 font-semibold text-white"
                  >
                    تأكيد التحصيل
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
