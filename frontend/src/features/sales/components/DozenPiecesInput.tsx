import { useState } from 'react'
import { normalizeDigitsToAscii } from '../../../shared/utils/validation'
import { dozenAndPiecesToQty, qtyToDozenAndPieces } from '../utils/dozenPieces'

interface DozenPiecesInputProps {
  lineIndex: number
  quantity: string
  targetUnit?: 'piece' | 'dozen'
  piecesPerUnit?: number
  onChangeQuantity: (nextQty: string, totalPieces?: number) => void
}

export function DozenPiecesInput({
  lineIndex,
  quantity,
  targetUnit = 'dozen',
  piecesPerUnit = 12,
  onChangeQuantity,
}: DozenPiecesInputProps) {
  const [draft, setDraft] = useState<{ dozens: string; pieces: string } | null>(null)

  const parsed =
    targetUnit === 'piece'
      ? (() => {
          const clean = quantity.trim()
          if (!/^\d+(?:\.\d+)?$/.test(clean)) return null
          const total = Math.round(Number(clean))
          if (total <= 0) return null
          return {
            dozens: Math.floor(total / piecesPerUnit),
            pieces: total % piecesPerUnit,
            totalPieces: total,
          }
        })()
      : qtyToDozenAndPieces(quantity, piecesPerUnit)

  const dozensValue = draft ? draft.dozens : parsed && parsed.totalPieces > 0 ? String(parsed.dozens) : ''
  const piecesValue = draft ? draft.pieces : parsed && parsed.totalPieces > 0 ? String(parsed.pieces) : ''

  const handleUpdate = (nextDozens: string, nextPieces: string) => {
    const cleanDozens = normalizeDigitsToAscii(nextDozens).replace(/\D/g, '')
    const cleanPieces = normalizeDigitsToAscii(nextPieces).replace(/\D/g, '')
    setDraft({ dozens: cleanDozens, pieces: cleanPieces })

    const dNum = cleanDozens === '' ? 0 : Number(cleanDozens)
    const pNum = cleanPieces === '' ? 0 : Number(cleanPieces)
    const total = dNum * piecesPerUnit + pNum

    if (targetUnit === 'piece') {
      onChangeQuantity(total > 0 ? String(total) : '', total > 0 ? total : undefined)
    } else {
      onChangeQuantity(
        dozenAndPiecesToQty(cleanDozens, cleanPieces, piecesPerUnit),
        total > 0 ? total : undefined,
      )
    }
  }

  return (
    <div className="col-span-2 flex flex-wrap items-center gap-2 rounded-md border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs sm:col-span-5">
      <span className="font-semibold text-slate-600">بالدستة والقطعة:</span>
      <label className="inline-flex items-center gap-1.5 text-slate-700" htmlFor={`sales_doz_${lineIndex}`}>
        <span>دستة</span>
        <input
          id={`sales_doz_${lineIndex}`}
          type="text"
          inputMode="numeric"
          dir="ltr"
          placeholder="0"
          value={dozensValue}
          onChange={(e) => handleUpdate(e.target.value, piecesValue)}
          onBlur={() => setDraft(null)}
          className="num-ltr h-8 w-14 rounded border border-slate-300 px-2 text-center text-xs font-semibold text-slate-900 focus:border-[#1E3A5F] focus:outline-none"
        />
      </label>
      <span className="text-slate-400">+</span>
      <label className="inline-flex items-center gap-1.5 text-slate-700" htmlFor={`sales_pcs_${lineIndex}`}>
        <span>قطعة</span>
        <input
          id={`sales_pcs_${lineIndex}`}
          type="text"
          inputMode="numeric"
          dir="ltr"
          placeholder="0"
          value={piecesValue}
          onChange={(e) => handleUpdate(dozensValue, e.target.value)}
          onBlur={() => setDraft(null)}
          className="num-ltr h-8 w-14 rounded border border-slate-300 px-2 text-center text-xs font-semibold text-slate-900 focus:border-[#1E3A5F] focus:outline-none"
        />
      </label>
      {parsed && parsed.totalPieces > 0 ? (
        <span className="mr-auto text-[11px] font-medium text-[#1E3A5F]">
          = <span className="num-ltr font-bold">{parsed.totalPieces}</span> قطعة
          {parsed.dozens > 0 ? (
            <>
              {' '}
              ({parsed.dozens} دستة{parsed.pieces > 0 ? ` و${parsed.pieces} قطعة` : ''})
            </>
          ) : null}
        </span>
      ) : (
        <span className="mr-auto text-[11px] text-slate-400">
          مثال: 2 دستة + 2 قطعة = 26 قطعة
        </span>
      )}
    </div>
  )
}
