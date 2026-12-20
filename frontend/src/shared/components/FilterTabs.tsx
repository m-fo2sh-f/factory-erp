export interface TabOption<T extends string> {
  value: T
  label: string
  count?: number
}

interface FilterTabsProps<T extends string> {
  options: TabOption<T>[]
  active: T
  onChange: (value: T) => void
  ariaLabel: string
}

export function FilterTabs<T extends string>({
  options,
  active,
  onChange,
  ariaLabel,
}: FilterTabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1"
    >
      {options.map((opt) => {
        const isActive = opt.value === active
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(opt.value)}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
              isActive
                ? 'bg-white text-[#1E3A5F] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' ? (
              <span
                className={`num-ltr rounded-full px-1.5 py-0.5 text-[11px] ${
                  isActive ? 'bg-slate-100 text-[#1E3A5F]' : 'bg-slate-200/70 text-slate-600'
                }`}
              >
                {opt.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
