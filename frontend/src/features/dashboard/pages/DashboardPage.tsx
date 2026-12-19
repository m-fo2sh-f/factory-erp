import { Link } from 'react-router-dom'
import { PageHeader } from '../../../shared/components/PageHeader'
import { useAuth } from '../../auth/hooks/useAuth'

export function DashboardPage() {
  const { settings } = useAuth()

  const summaryPlaceholders = [
    { label: 'صافي المبيعات', value: '0.00', unit: 'جنيه', note: 'بعد خصم المرتجعات' },
    { label: 'إجمالي المشتريات', value: '0.00', unit: 'جنيه', note: 'خامات ومستلزمات' },
    { label: 'المصروفات اليومية', value: '0.00', unit: 'جنيه', note: 'رواتب وتشغيل ونثريات' },
    { label: 'لينا عند التجار', value: '0.00', unit: 'جنيه', note: 'إجمالي الأرصدة المستحقة' },
    { label: 'علينا للموردين', value: '0.00', unit: 'جنيه', note: 'إجمالي المستحق للموردين' },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="الرئيسية والإحصائيات"
        description={`ملخص العمل الحالي لـ ${settings?.factory_name ?? 'المصنع'} — الأرقام الظاهرة مبدئية الآن وستتحدث تلقائياً بمجرد بدء تسجيل الفواتير والمصروفات.`}
        actions={
          <Link
            to="/settings"
            className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            تعديل بيانات المصنع
          </Link>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-700">
        <span className="font-semibold">أرقام مبدئية قبل بدء التشغيل</span>
        <span className="text-slate-500">سيتم تفعيل الفواتير والمخزن والحسابات تباعاً</span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {summaryPlaceholders.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <p className="text-sm font-medium text-slate-600">{card.label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              <span className="num-ltr">{card.value}</span>{' '}
              <span className="text-sm font-medium text-slate-500">{card.unit}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">{card.note}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
