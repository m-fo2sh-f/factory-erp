import { describe, expect, it } from 'vitest'
import { formatArabicDate, formatMoney, formatQty } from './formatters'

describe('formatters', () => {
  it('formats money in English digits with exact decimal half-up rounding and thousands separator', () => {
    expect(formatMoney('1.005')).toBe('1.01')
    expect(formatMoney('-10.005')).toBe('-10.01')
    expect(formatMoney('-0.001')).toBe('0.00')
    expect(formatMoney('12825.5')).toBe('12,825.50')
    expect(formatMoney('15000000.75')).toBe('15,000,000.75')
    expect(formatMoney('invalid')).toBe('0.00')
  })

  it('formats quantities up to 3 decimal places without trailing zeros or float drift', () => {
    expect(formatQty('405.400')).toBe('405.4')
    expect(formatQty('7.500')).toBe('7.5')
    expect(formatQty('418.6254')).toBe('418.625')
    expect(formatQty('418.6255')).toBe('418.626')
    expect(formatQty('-12.500')).toBe('-12.5')
    expect(formatQty('bad')).toBe('0')
  })

  it('formats ISO and MySQL datetime strings as DD/MM/YYYY', () => {
    expect(formatArabicDate('2026-12-19')).toBe('19/12/2026')
    expect(formatArabicDate('2026-12-19T14:00:00Z')).toBe('19/12/2026')
    expect(formatArabicDate('2026-12-19 14:30:00')).toBe('19/12/2026')
    expect(formatArabicDate('')).toBe('')
  })
})
