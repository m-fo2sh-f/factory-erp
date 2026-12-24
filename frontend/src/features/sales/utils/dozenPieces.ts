function parseNonNegativeInt(raw: string): bigint {
  const digits = raw.trim()
  if (!/^\d+$/.test(digits)) {
    return 0n
  }
  return BigInt(digits)
}

function stripTrailingZeros(decimalText: string): string {
  if (!decimalText.includes('.')) return decimalText
  return decimalText.replace(/\.?0+$/, '')
}

/**
 * Converts dozens + loose pieces to DECIMAL(12,3) dozen quantity using exact BigInt math.
 * Example: (2, 2) with 12 pcs/dozen => 26 / 12 => "2.167"
 */
export function dozenAndPiecesToQty(
  dozensRaw: string,
  piecesRaw: string,
  piecesPerDozen = 12,
): string {
  if (dozensRaw.trim() === '' && piecesRaw.trim() === '') {
    return ''
  }

  const perUnit = BigInt(piecesPerDozen > 0 ? piecesPerDozen : 12)
  const dozens = parseNonNegativeInt(dozensRaw)
  const pieces = parseNonNegativeInt(piecesRaw)
  const totalPieces = dozens * perUnit + pieces

  if (totalPieces === 0n) {
    return '0'
  }

  // Round half-up to 3 decimal places: (totalPieces * 1000 + floor(perUnit/2)) / perUnit
  const scaled = (totalPieces * 1000n + perUnit / 2n) / perUnit
  const intPart = scaled / 1000n
  const fracPart = (scaled % 1000n).toString().padStart(3, '0')

  return stripTrailingZeros(`${intPart.toString()}.${fracPart}`)
}

/**
 * Converts DECIMAL(12,3) dozen quantity back into nearest whole pieces & (dozens, loose pieces).
 * Example: "2.167" => { dozens: 2, pieces: 2, totalPieces: 26 }
 */
export function qtyToDozenAndPieces(
  qtyRaw: string,
  piecesPerDozen = 12,
): { dozens: number; pieces: number; totalPieces: number } | null {
  const trimmed = qtyRaw.trim()
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return null
  }

  const [intPart = '0', fracPart = ''] = trimmed.split('.', 2)
  const scaledQty = BigInt(`${intPart}${fracPart.padEnd(3, '0').slice(0, 3)}`)
  const perUnit = BigInt(piecesPerDozen > 0 ? piecesPerDozen : 12)

  // totalPieces = round half-up of (scaledQty * perUnit / 1000)
  const totalPiecesBig = (scaledQty * perUnit + 500n) / 1000n
  const totalPieces = Number(totalPiecesBig)
  const dozens = Math.floor(totalPieces / Number(perUnit))
  const pieces = totalPieces % Number(perUnit)

  return { dozens, pieces, totalPieces }
}

export function formatDozenPiecesLabel(qtyRaw: string, piecesPerDozen = 12): string | null {
  const parts = qtyToDozenAndPieces(qtyRaw, piecesPerDozen)
  if (!parts || parts.totalPieces <= 0) return null
  if (parts.pieces === 0) return `${parts.totalPieces} قطعة`
  if (parts.dozens === 0) return `${parts.pieces} قطعة`
  return `${parts.dozens} دستة و${parts.pieces} قطعة (${parts.totalPieces} ق)`
}
