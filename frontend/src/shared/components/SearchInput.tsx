import { Search } from 'lucide-react'
import { normalizeDigitsToAscii } from '../utils/validation'

interface SearchInputProps {
  value: string
  onChange: (value: string) => void
  placeholder: string
  label?: string
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  label = 'بحث',
}: SearchInputProps) {
  return (
    <div className="relative flex-1">
      <Search className="pointer-events-none absolute inset-y-0 right-3 my-auto h-4 w-4 text-slate-400" />
      <input
        type="search"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(normalizeDigitsToAscii(e.target.value))}
        placeholder={placeholder}
        className="min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 pr-9 pl-3.5 text-sm text-slate-900 outline-none focus:border-[#1E3A5F] focus:ring-2 focus:ring-[#1E3A5F]/15"
      />
    </div>
  )
}
