import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { apiClient, extractApiErrorMessage } from '../../../shared/api/client'
import type { ApiEnvelope } from '../../../shared/api/types'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { formatArabicDate } from '../../../shared/utils/formatters'
import { useAuth } from '../../auth/hooks/useAuth'

interface SessionRow {
  id: number
  name: string
  is_current: boolean
  last_used_at: string | null
  expires_at: string | null
  created_at: string | null
}

export function ActiveSessionsPanel() {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const sessionsQuery = useQuery({
    queryKey: ['auth-sessions', factoryKey],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get<ApiEnvelope<SessionRow[]>>('/auth/sessions', { signal })
      return res.data.data
    },
    enabled: Boolean(factoryKey),
  })

  const revokeMutation = useMutation({
    mutationFn: (id: number) => apiClient.delete(`/auth/sessions/${id}`),
    onSuccess: async () => {
      setMsg({ type: 'success', text: 'تم إنهاء الجلسة بنجاح' })
      await queryClient.invalidateQueries({ queryKey: ['auth-sessions', factoryKey] })
    },
    onError: (err) => setMsg({ type: 'error', text: extractApiErrorMessage(err, 'تعذر إنهاء الجلسة') }),
  })

  const sessions = sessionsQuery.data ?? []

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-[#1E3A5F]" />
        <div>
          <h2 className="text-base font-bold text-slate-900">الأجهزة والجلسات المسجّلة</h2>
          <p className="text-xs text-slate-600">يمكنك إنهاء أي جلسة مفتوحة على جهاز قديم أو مفقود فوراً.</p>
        </div>
      </div>

      {msg ? <AlertBanner variant={msg.type} message={msg.text} /> : null}

      {sessionsQuery.isLoading ? (
        <p className="text-xs text-slate-500">جاري تحميل الجلسات...</p>
      ) : sessions.length === 0 ? (
        <p className="text-xs text-slate-500">لا توجد جلسات نشطة حالياً.</p>
      ) : (
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {sessions.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
              <div>
                <p className="font-semibold text-slate-900">
                  {s.name}{' '}
                  {s.is_current ? (
                    <span className="mr-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      الجهاز الحالي
                    </span>
                  ) : null}
                </p>
                <p className="text-slate-500">
                  آخر نشاط: {s.last_used_at ? formatArabicDate(s.last_used_at.slice(0, 10)) : '—'}
                </p>
              </div>
              {!s.is_current ? (
                <button
                  type="button"
                  disabled={revokeMutation.isPending}
                  onClick={() => revokeMutation.mutate(s.id)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-red-200 px-2.5 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>إنهاء الجلسة</span>
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
