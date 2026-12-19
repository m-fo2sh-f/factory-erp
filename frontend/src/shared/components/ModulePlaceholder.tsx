import { Layers } from 'lucide-react'
import { PageHeader } from './PageHeader'

interface ModulePlaceholderProps {
  title: string
  description: string
  plannedItems: string[]
}

export function ModulePlaceholder({
  title,
  description,
  plannedItems,
}: ModulePlaceholderProps) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-3 text-slate-800">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#1E3A5F]">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold">هذا القسم قيد التجهيز في المرحلة التالية</h2>
            <p className="text-sm text-slate-600">
              تم فصل حسابات ومخازن كل مصنع عن الآخر بنجاح، وسيتم تشغيل هذه الشاشة بالخصائص التالية قريباً:
            </p>
          </div>
        </div>
        <ul className="mt-4 list-disc space-y-2 pr-6 text-sm text-slate-700">
          {plannedItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  )
}
