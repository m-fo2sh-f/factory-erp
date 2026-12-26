import { Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue'
import { normalizeDigitsToAscii } from '../../../shared/utils/validation'
import { useItemsQuery } from '../hooks/useItemsQuery'
import { ITEM_SHORT_UNIT_LABELS, type CatalogItem, type ItemType } from '../types'

interface ItemSearchSelectProps {
  id: string
  label: string
  ariaLabel?: string
  itemType?: ItemType
  excludeType?: ItemType
  selectedId: string
  initialLabel?: string
  placeholder?: string
  compact?: boolean
  disabled?: boolean
  error?: string
  onSelect: (itemId: string, item: CatalogItem | null) => void
}

export function ItemSearchSelect({
  id,
  label,
  ariaLabel,
  itemType,
  excludeType,
  selectedId,
  initialLabel = '',
  placeholder = 'ابحث باسم الصنف أو الكود...',
  compact = true,
  disabled = false,
  error,
  onSelect,
}: ItemSearchSelectProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [queryText, setQueryText] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)
  const [chosen, setChosen] = useState<{ id: string; label: string } | null>(null)
  const normalizedInput = normalizeDigitsToAscii(queryText.trim())
  const debouncedSearch = useDebouncedValue(normalizedInput, 250)
  const isPendingDebounce = normalizedInput !== debouncedSearch

  const query = useItemsQuery({
    type: itemType,
    exclude_type: excludeType,
    search: debouncedSearch || undefined,
    active_only: true,
    per_page: 25,
  })

  const suggestions = useMemo(() => (isPendingDebounce ? [] : (query.data?.data ?? [])), [isPendingDebounce, query.data])

  const resolvedLabel = useMemo(() => {
    if (!selectedId) return ''
    if (chosen && chosen.id === selectedId) return chosen.label
    const matched = (query.data?.data ?? []).find((i) => String(i.id) === selectedId)
    if (matched) return `${matched.name} (${ITEM_SHORT_UNIT_LABELS[matched.unit]})`
    return initialLabel
  }, [selectedId, chosen, query.data, initialLabel])

  const displayValue = isOpen ? queryText : resolvedLabel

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

  const handleChoose = (item: CatalogItem) => {
    const itemLabel = `${item.name} (${ITEM_SHORT_UNIT_LABELS[item.unit]})`
    setChosen({ id: String(item.id), label: itemLabel })
    setQueryText('')
    setActiveIndex(-1)
    setIsOpen(false)
    onSelect(String(item.id), item)
  }

  const safeActiveIndex =
    isOpen && suggestions.length > 0 && activeIndex >= 0 && activeIndex < suggestions.length
      ? activeIndex
      : -1

  return (
    <div ref={containerRef} className={compact ? 'relative space-y-1' : 'relative space-y-1.5'}>
      <label
        htmlFor={id}
        className={`block font-semibold ${compact ? 'text-xs text-slate-700' : 'text-sm text-slate-800'}`}
      >
        {label}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          name={id}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={isOpen}
          aria-autocomplete="list"
          aria-controls={`${id}_listbox`}
          aria-activedescendant={safeActiveIndex >= 0 ? `${id}_opt_${safeActiveIndex}` : undefined}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${id}_error` : undefined}
          autoComplete="off"
          disabled={disabled}
          value={displayValue}
          placeholder={resolvedLabel || placeholder}
          onFocus={() => {
            if (disabled) return
            // Keep search blank on focus so we don't query backend with formatted label like "عباية (قطعة)"
            setQueryText('')
            setIsOpen(true)
            setActiveIndex(suggestions.length > 0 ? 0 : -1)
          }}
          onChange={(e) => {
            const next = e.target.value
            setQueryText(next)
            setIsOpen(true)
            setActiveIndex(0)
            if (selectedId && next !== resolvedLabel) {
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
            } else if (e.key === 'Enter' && isOpen) {
              if (!isPendingDebounce && !query.isFetching && suggestions.length > 0) {
                const target = suggestions[safeActiveIndex >= 0 ? safeActiveIndex : 0]
                if (target) {
                  e.preventDefault()
                  handleChoose(target)
                }
              }
            } else if (e.key === 'Escape' && isOpen) {
              e.stopPropagation()
              setIsOpen(false)
              setQueryText('')
              setActiveIndex(-1)
            }
          }}
          className={`min-h-11 w-full rounded-lg border bg-white py-2 pr-8 pl-8 text-right text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 disabled:bg-slate-100 disabled:text-slate-500 ${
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
            aria-label="مسح الصنف"
            onMouseDown={(e) => {
              e.preventDefault()
              setChosen(null)
              setQueryText('')
              onSelect('', null)
              setIsOpen(true)
            }}
            className="absolute left-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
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
            <li className="px-3 py-2 text-center text-xs text-red-700">تعذر تحميل الأصناف — حاول مرة أخرى</li>
          ) : isPendingDebounce || (query.isFetching && suggestions.length === 0) ? (
            <li className="px-3 py-2 text-center text-xs text-slate-500">جاري البحث...</li>
          ) : suggestions.length === 0 ? (
            <li className="px-3 py-2 text-center text-xs text-slate-500">لا يوجد صنف مطابق للبحث</li>
          ) : (
            suggestions.map((item, idx) => {
              const isHighlighted = idx === safeActiveIndex
              return (
                <li
                  id={`${id}_opt_${idx}`}
                  key={item.id}
                  role="option"
                  aria-selected={isHighlighted || String(item.id) === selectedId}
                >
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      if (isPendingDebounce || query.isFetching) return
                      handleChoose(item)
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-right text-xs transition-colors hover:bg-slate-50 ${
                      isHighlighted ? 'bg-sky-100 font-semibold text-[#1E3A5F]' : 'text-slate-800'
                    }`}
                  >
                    <span className="truncate">{item.name}</span>
                    <span className="shrink-0 text-[11px] text-slate-500">
                      {ITEM_SHORT_UNIT_LABELS[item.unit]}
                    </span>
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
