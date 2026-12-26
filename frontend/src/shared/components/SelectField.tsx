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
  error?: string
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
  error,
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
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? `${id}_error` : undefined}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={`min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 disabled:bg-slate-100 disabled:text-slate-500 ${
          error
            ? 'border-red-400 focus:border-red-600 focus:ring-red-200'
            : 'border-slate-300 focus:border-[#1E3A5F] focus:ring-[#1E3A5F]/15'
        }`}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error ? (
        <p id={`${id}_error`} role="alert" className="text-[11px] font-semibold text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function FieldHint({ children }: { children: ReactNode }) {
  return <p className="text-xs text-slate-500">{children}</p>
}
