import { formatQty } from './formatters'

/**
 * Pure BigInt helper to display finished goods in human-readable dozens & loose pieces.
 * - For finished items stored in pieces (e.g. "23"): "23 قطعة (1 دستة و11 قطعة)"
 * - For legacy items stored in dozens (e.g. "1.917"): "1 دستة و11 قطعة"
 * - For fabrics / supplies (kg, cone, supply piece): normal formatted quantity + unitWord.
 */
export function formatQtyForUnit(
  qtyRaw: string | number,
  unit: string,
  unitWord: string,
  piecesPerUnit = 12,
  isFinished = false,
): string {
  const text = String(qtyRaw).trim()
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) {
    return `${formatQty(qtyRaw)} ${unitWord}`
  }

  const isNeg = text.startsWith('-')
  const absText = isNeg ? text.slice(1) : text
  const prefix = isNeg ? '−' : ''

  if (unit === 'dozen') {
    const [intPart = '0', fracPart = ''] = absText.split('.', 2)
    const scaledQty = BigInt(`${intPart}${fracPart.padEnd(3, '0').slice(0, 3)}`)
    const perUnit = BigInt(piecesPerUnit > 0 ? piecesPerUnit : 12)
    const totalPieces = Number((scaledQty * perUnit + 500n) / 1000n)

    if (totalPieces === 0) return `0 ${unitWord}`
    const dozens = Math.floor(totalPieces / Number(perUnit))
    const pieces = totalPieces % Number(perUnit)
    if (dozens === 0) return `${prefix}${pieces} قطعة`
    if (pieces === 0) return `${prefix}${dozens} ${unitWord}`
    return `${prefix}${dozens} ${unitWord} و${pieces} قطعة`
  }

  if (isFinished && unit === 'piece') {
    const [intPart = '0', fracPart = ''] = absText.split('.', 2)
    const scaled = BigInt(`${intPart}${fracPart.padEnd(3, '0').slice(0, 3)}`)
    const wholeBig = (scaled + 500n) / 1000n
    if (wholeBig === 0n) return `0 ${unitWord}`
    // Finished items stored as individual pieces always convert to dozens at 12 pieces/dozen
    // (items.pieces_per_unit is 1 for unit='piece').
    const perDozen = 12n
    const dozens = wholeBig / perDozen
    const rem = wholeBig % perDozen
    if (dozens === 0n) return `${prefix}${wholeBig.toString()} قطعة`
    if (rem === 0n) return `${prefix}${wholeBig.toString()} قطعة (${dozens.toString()} دستة)`
    return `${prefix}${wholeBig.toString()} قطعة (${dozens.toString()} دستة و${rem.toString()} قطعة)`
  }

  return `${formatQty(qtyRaw)} ${unitWord}`
}

/**
 * Exact BigInt calculation for (totalPieces * dozenPrice) / piecesPerUnit, rounded half-up to 2 decimals.
 * Eliminates repeating-fraction drift (e.g. 23 pcs @ 1710/doz = 3277.50, NOT 3278.07).
 */
export function calcExactDozenPiecesSubtotal(
  totalPieces: number,
  unitPriceRaw: string,
  piecesPerUnit = 12,
): string {
  const trimmed = unitPriceRaw.trim()
  if (!Number.isInteger(totalPieces) || totalPieces <= 0 || !/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return '0.00'
  }

  const [intPart = '0', fracPart = ''] = trimmed.split('.', 2)
  const scaledPrice = BigInt(`${intPart}${fracPart.padEnd(2, '0').slice(0, 2)}`)
  const perUnit = BigInt(piecesPerUnit > 0 ? piecesPerUnit : 12)

  const numerator = BigInt(totalPieces) * scaledPrice
  const roundedPiasters = (numerator + perUnit / 2n) / perUnit

  const egp = roundedPiasters / 100n
  const piasters = (roundedPiasters % 100n).toString().padStart(2, '0')
  return `${egp.toString()}.${piasters}`
}
