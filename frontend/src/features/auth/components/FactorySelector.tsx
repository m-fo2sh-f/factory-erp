import { Building2, Check } from 'lucide-react'
import type { FactoryKey, FactoryOption } from '../../../shared/api/types'

interface FactorySelectorProps {
  factories: FactoryOption[]
  selected: FactoryKey
  onSelect: (key: FactoryKey) => void
}

export function FactorySelector({
  factories,
  selected,
  onSelect,
}: FactorySelectorProps) {
  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-slate-800">اختر المصنع</label>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {factories.map((factory) => {
          const isSelected = factory.key === selected
          const isFactoryOne = factory.key === 'factory_1'

          const activeCardStyle = isFactoryOne
            ? 'border-[#1E3A5F] bg-sky-50/70 text-slate-900'
            : 'border-amber-700 bg-amber-50/70 text-slate-900'

          const activeIconStyle = isFactoryOne
            ? 'bg-[#1E3A5F] text-white'
            : 'bg-amber-700 text-white'

          const activeBadgeStyle = isFactoryOne
            ? 'bg-[#1E3A5F] text-white'
            : 'bg-amber-700 text-white'

          return (
            <button
              key={factory.key}
              type="button"
              onClick={() => onSelect(factory.key)}
              aria-pressed={isSelected}
              className={`relative flex items-start gap-2.5 rounded-lg border p-3 text-right transition-colors ${
                isSelected
                  ? activeCardStyle
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <div
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
                  isSelected ? activeIconStyle : 'bg-slate-100 text-slate-600'
                }`}
              >
                <Building2 className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <p className="truncate text-sm font-bold">{factory.name}</p>
                  {isSelected ? (
                    <span
                      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${activeBadgeStyle}`}
                    >
                      <Check className="h-3 w-3" />
                      <span>مختار</span>
                    </span>
                  ) : null}
                </div>
                {factory.subtitle ? (
                  <p className="truncate text-xs text-slate-500">{factory.subtitle}</p>
                ) : null}
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
