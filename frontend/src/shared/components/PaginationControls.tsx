import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { PaginationMeta } from '../api/types'

interface PaginationControlsProps {
  meta: PaginationMeta | undefined
  onPageChange: (page: number) => void
}

export function PaginationControls({ meta, onPageChange }: PaginationControlsProps) {
  if (!meta || meta.last_page <= 1) {
    return null
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700">
      <span>
        إجمالي السجلات: <strong className="num-ltr">{meta.total}</strong> — صفحة{' '}
        <strong className="num-ltr">{meta.current_page}</strong> من{' '}
        <strong className="num-ltr">{meta.last_page}</strong>
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={meta.current_page <= 1}
          onClick={() => onPageChange(meta.current_page - 1)}
          className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ChevronRight className="h-4 w-4" />
          <span>السابق</span>
        </button>
        <button
          type="button"
          disabled={meta.current_page >= meta.last_page}
          onClick={() => onPageChange(meta.current_page + 1)}
          className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span>التالي</span>
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
