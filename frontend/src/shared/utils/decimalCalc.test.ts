import { describe, expect, it } from 'vitest'
import {
  addDecimal,
  compareDecimal,
  mulDecimal,
  subDecimal,
  sumDecimal,
} from './decimalCalc'

describe('decimalCalc (BigInt exact decimal preview)', () => {
  it('computes net weight and fabric line subtotal without JS floating-point error', () => {
    expect(subDecimal('418.600', '13.200', 3)).toBe('405.400')
    expect(mulDecimal('405.400', '122.00', 2)).toBe('49458.80')
    expect(addDecimal('0.1', '0.2', 2)).toBe('0.30')
    expect(mulDecimal('7.5', '1710', 2)).toBe('12825.00')
  })

  it('handles half-up rounding, large multi-million sums, and comparisons', () => {
    expect(mulDecimal('1.005', '1', 2)).toBe('1.01')
    expect(sumDecimal(['9999999.99', '0.01', '2500000.50'], 2)).toBe('12500000.50')
    expect(compareDecimal('13.200', '418.600', 3)).toBe(-1)
    expect(compareDecimal('10.000', '10', 3)).toBe(0)
    expect(compareDecimal('10.001', '10.000', 3)).toBe(1)
  })

  it('handles negative values, scale 0, invalid/empty input, and outputScale bounds', () => {
    expect(subDecimal('5.00', '8.25', 2)).toBe('-3.25')
    expect(mulDecimal('-2.5', '3', 0)).toBe('-8')
    expect(addDecimal('', 'invalid', 2)).toBe('0.00')
    expect(mulDecimal('1.5', '2.5', 0)).toBe('4')
    expect(() => mulDecimal('1', '1', 13)).toThrow(RangeError)
    expect(() => mulDecimal('1', '1', -1)).toThrow(RangeError)
  })
})
