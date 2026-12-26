import { normalizeDigitsToAscii } from '../utils/validation'

interface BaseFieldProps {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  dir?: 'rtl' | 'ltr' | 'auto'
  inputMode?: 'text' | 'decimal' | 'numeric' | 'tel'
  autoComplete?: string
  autoCapitalize?: string
  autoCorrect?: 'on' | 'off'
  className?: string
}

interface TextInputFieldProps extends BaseFieldProps {
  type?: 'text' | 'date' | 'tel'
  compact?: boolean
  ariaLabel?: string
}

export function TextInputField({
  id,
  label,
  value,
  onChange,
  placeholder,
  dir = 'rtl',
  type = 'text',
  compact = false,
  ariaLabel,
  inputMode,
  autoComplete,
  autoCapitalize,
  autoCorrect,
  className = '',
}: TextInputFieldProps) {
  const isNumericField = inputMode === 'decimal' || inputMode === 'numeric'
  const resolvedAutoComplete =
    autoComplete ?? (isNumericField || inputMode === 'tel' || type === 'tel' ? 'off' : undefined)

  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      <label
        htmlFor={id}
        className={`block font-semibold ${compact ? 'text-xs text-slate-700' : 'text-sm text-slate-800'}`}
      >
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        dir={dir}
        aria-label={ariaLabel}
        inputMode={inputMode}
        autoComplete={resolvedAutoComplete}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        value={value}
        onChange={(e) => {
          const raw = e.target.value
          onChange(isNumericField ? normalizeDigitsToAscii(raw) : raw)
        }}
        placeholder={placeholder}
        className={`min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-right text-sm text-slate-900 outline-none focus:border-[#1E3A5F] focus:ring-2 focus:ring-[#1E3A5F]/15 ${className}`}
      />
    </div>
  )
}

interface TextAreaFieldProps extends BaseFieldProps {
  rows?: number
}

export function TextAreaField({
  id,
  label,
  value,
  onChange,
  placeholder,
  rows = 2,
}: TextAreaFieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-slate-800">
        {label}
      </label>
      <textarea
        id={id}
        name={id}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#1E3A5F] focus:ring-2 focus:ring-[#1E3A5F]/15"
      />
    </div>
  )
}
