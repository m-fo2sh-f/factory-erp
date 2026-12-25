import { describe, expect, it } from 'vitest'
import { calcExactDozenPiecesSubtotal, formatQtyForUnit } from '../../../shared/utils/dozenDisplay'
import { dozenAndPiecesToQty, formatDozenPiecesLabel, qtyToDozenAndPieces } from './dozenPieces'

describe('dozenPieces utilities', () => {
  it('converts dozens and loose pieces accurately to DECIMAL(12,3)', () => {
    expect(dozenAndPiecesToQty('2', '2')).toBe('2.167')
    expect(dozenAndPiecesToQty('0', '13')).toBe('1.083')
    expect(dozenAndPiecesToQty('7', '6')).toBe('7.5')
    expect(dozenAndPiecesToQty('7', '3')).toBe('7.25')
    expect(dozenAndPiecesToQty('3', '0')).toBe('3')
    expect(dozenAndPiecesToQty('', '')).toBe('')
  })

  it('converts decimal dozen quantities back to whole dozens and pieces', () => {
    expect(qtyToDozenAndPieces('2.167')).toEqual({ dozens: 2, pieces: 2, totalPieces: 26 })
    expect(qtyToDozenAndPieces('1.083')).toEqual({ dozens: 1, pieces: 1, totalPieces: 13 })
    expect(qtyToDozenAndPieces('7.5')).toEqual({ dozens: 7, pieces: 6, totalPieces: 90 })
    expect(formatDozenPiecesLabel('2.167')).toBe('2 دستة و2 قطعة (26 ق)')
    expect(formatDozenPiecesLabel('7.5')).toBe('7 دستة و6 قطعة (90 ق)')
  })

  it('formats stock for workers and computes exact piece-based invoice subtotals', () => {
    expect(formatQtyForUnit('1.917', 'dozen', 'دستة')).toBe('1 دستة و11 قطعة')
    expect(formatQtyForUnit('2.000', 'dozen', 'دستة')).toBe('2 دستة')
    expect(formatQtyForUnit('0.917', 'dozen', 'دستة')).toBe('11 قطعة')
    expect(formatQtyForUnit('23.000', 'piece', 'قطعة', 12, true)).toBe('23 قطعة (1 دستة و11 قطعة)')
    expect(formatQtyForUnit('23.000', 'piece', 'قطعة', 1, true)).toBe('23 قطعة (1 دستة و11 قطعة)')
    expect(formatQtyForUnit('240.000', 'piece', 'قطعة', 1, true)).toBe('240 قطعة (20 دستة)')
    expect(formatQtyForUnit('288.000', 'piece', 'قطعة', 1, true)).toBe('288 قطعة (24 دستة)')
    expect(formatQtyForUnit('24.000', 'piece', 'قطعة', 12, true)).toBe('24 قطعة (2 دستة)')
    expect(formatQtyForUnit('5.000', 'piece', 'قطعة', 12, true)).toBe('5 قطعة')
    expect(formatQtyForUnit('12.500', 'kg', 'كيلو')).toBe('12.5 كيلو')

    // Zero piaster drift: 23 * 1710 / 12 = 3277.50 (NOT 1.917 * 1710 = 3278.07)
    expect(calcExactDozenPiecesSubtotal(23, '1710.00')).toBe('3277.50')
    expect(calcExactDozenPiecesSubtotal(13, '1710.00')).toBe('1852.50')
    expect(calcExactDozenPiecesSubtotal(26, '1710.00')).toBe('3705.00')
    expect(calcExactDozenPiecesSubtotal(90, '1710.00')).toBe('12825.00')
  })
})
