import { Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue'
import { normalizeDigitsToAscii } from '../../../shared/utils/validation'
import { usePartiesQuery } from '../hooks/usePartiesQuery'
import type { PartyItem, PartyType } from '../types'

interface PartySearchSelectProps {
  id: string
  label: string
  partyType: PartyType
  selectedId: string
  initialLabel?: string
  placeholder?: string
  disabled?: boolean
  error?: string
  onSelect: (partyId: string, party: PartyItem | null) => void
}

export function PartySearchSelect({
  id,
  label,
  partyType,
  selectedId,
  initialLabel = '',
  placeholder,
  disabled = false,
  error,
  onSelect,
}: PartySearchSelectProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [queryText, setQueryText] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(null)
  const normalizedInput = normalizeDigitsToAscii(queryText.trim())
  const debouncedSearch = useDebouncedValue(normalizedInput, 250)
  const isPendingDebounce = normalizedInput !== debouncedSearch

  const query = usePartiesQuery({
    type: partyType,
    search: debouncedSearch || undefined,
    active_only: true,
    per_page: 20,
  })

  const suggestions = useMemo(() => (isPendingDebounce ? [] : (query.data?.data ?? [])), [isPendingDebounce, query.data])

  const resolvedSelectedName = useMemo(() => {
    if (!selectedId) return ''
    if (chosen && chosen.id === selectedId) return chosen.name
    const matched = (query.data?.data ?? []).find((p) => String(p.id) === selectedId)
    if (matched) return matched.name
    return initialLabel
  }, [selectedId, chosen, query.data, initialLabel])

  const displayValue = isOpen ? queryText : resolvedSelectedName

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
        setQueryText('')
        setActiveIndex(-1)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const defaultPlaceholder =
    partyType === 'trader' ? 'ابحث باسم التاجر أو رقم الموبايل...' : 'ابحث باسم المورد أو رقم الموبايل...'

  const handleChoose = (party: PartyItem) => {
    setChosen({ id: String(party.id), name: party.name })
    setQueryText('')
    setActiveIndex(-1)
    setIsOpen(false)
    onSelect(String(party.id), party)
  }

  const handleClear = () => {
    setChosen(null)
    setQueryText('')
    setActiveIndex(-1)
    onSelect('', null)
    setIsOpen(true)
  }

  const safeActiveIndex =
    isOpen && suggestions.length > 0 && activeIndex >= 0 && activeIndex < suggestions.length
      ? activeIndex
      : -1

  return (
    <div ref={containerRef} className="relative flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-slate-800">
        {label}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          aria-controls={`${id}_listbox`}
          aria-activedescendant={safeActiveIndex >= 0 ? `${id}_opt_${safeActiveIndex}` : undefined}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${id}_error` : undefined}
          autoComplete="off"
          disabled={disabled}
          value={displayValue}
          placeholder={resolvedSelectedName || placeholder || defaultPlaceholder}
          onFocus={() => {
            if (disabled) return
            setQueryText('')
            setIsOpen(true)
            setActiveIndex(suggestions.length > 0 ? 0 : -1)
          }}
          onChange={(e) => {
            const next = e.target.value
            setQueryText(next)
            setIsOpen(true)
            setActiveIndex(0)
            if (selectedId && next !== resolvedSelectedName) {
              setChosen(null)
              onSelect('', null)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              if (!isOpen) {
                setIsOpen(true)
                setActiveIndex(0)
              } else if (suggestions.length > 0) {
                setActiveIndex((prev) => (prev + 1) % suggestions.length)
              }
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              if (suggestions.length > 0) {
                setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1))
              }
            } else if (e.key === 'Enter' && isOpen && !isPendingDebounce && !query.isFetching && suggestions.length > 0) {
              const target = suggestions[safeActiveIndex >= 0 ? safeActiveIndex : 0]
              if (target) {
                e.preventDefault()
                handleChoose(target)
              }
            } else if (e.key === 'Escape' && isOpen) {
              e.stopPropagation()
              setIsOpen(false)
              setQueryText('')
              setActiveIndex(-1)
            }
          }}
          className={`min-h-11 w-full rounded-lg border bg-white py-2.5 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 disabled:bg-slate-100 disabled:text-slate-500 ${
            error
              ? 'border-red-400 focus:border-red-600 focus:ring-red-200'
              : selectedId
                ? 'border-[#1E3A5F]/60 font-semibold focus:border-[#1E3A5F] focus:ring-[#1E3A5F]/15'
                : 'border-slate-300 focus:border-[#1E3A5F] focus:ring-[#1E3A5F]/15'
          }`}
        />
        {(displayValue || selectedId) && !disabled ? (
          <button
            type="button"
            aria-label="مسح الاختيار"
            onMouseDown={(e) => {
              e.preventDefault()
              handleClear()
            }}
            className="absolute left-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {error ? (
        <p id={`${id}_error`} role="alert" className="text-[11px] font-semibold text-red-700">
          {error}
        </p>
      ) : null}

      {isOpen && !disabled ? (
        <ul
          id={`${id}_listbox`}
          role="listbox"
          className="absolute top-full right-0 z-40 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {query.isError ? (
            <li className="px-3 py-2.5 text-center text-xs text-red-700">تعذر تحميل الأسماء — حاول مرة أخرى</li>
          ) : isPendingDebounce || (query.isFetching && suggestions.length === 0) ? (
            <li className="px-3 py-2.5 text-center text-xs text-slate-500">جاري البحث...</li>
          ) : suggestions.length === 0 ? (
            <li className="px-3 py-2.5 text-center text-xs text-slate-500">
              {partyType === 'trader' ? 'لا يوجد تاجر مطابق للبحث' : 'لا يوجد مورد مطابق للبحث'}
            </li>
          ) : (
            suggestions.map((party, idx) => {
              const isSelected = String(party.id) === selectedId
              const isHighlighted = idx === safeActiveIndex
              return (
                <li id={`${id}_opt_${idx}`} key={party.id} role="option" aria-selected={isSelected || isHighlighted}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      if (isPendingDebounce || query.isFetching) return
                      handleChoose(party)
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-right text-sm transition-colors hover:bg-slate-50 ${
                      isHighlighted
                        ? 'bg-sky-100 font-semibold text-[#1E3A5F]'
                        : isSelected
                          ? 'bg-sky-50 font-semibold text-[#1E3A5F]'
                          : 'text-slate-800'
                    }`}
                  >
                    <span className="truncate">{party.name}</span>
                    {party.phone ? (
                      <span className="num-ltr shrink-0 text-xs text-slate-500">{party.phone}</span>
                    ) : null}
                  </button>
                </li>
              )
            })
          )}
        </ul>
      ) : null}
    </div>
  )
}
