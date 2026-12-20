import type { ReactNode } from 'react'

export interface SelectOption {
  value: string
  label: string
}

interface SelectFieldProps {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  disabled?: boolean
  compact?: boolean
  ariaLabel?: string
}

export function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  disabled = false,
  compact = false,
  ariaLabel,
}: SelectFieldProps) {
  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      <label
        htmlFor={id}
        className={`block font-semibold ${compact ? 'text-xs text-slate-700' : 'text-sm text-slate-800'}`}
      >
        {label}
      </label>
      <select
        id={id}
        name={id}
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#1E3A5F] focus:ring-2 focus:ring-[#1E3A5F]/15 disabled:bg-slate-100 disabled:text-slate-500"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function FieldHint({ children }: { children: ReactNode }) {
  return <p className="text-xs text-slate-500">{children}</p>
}
