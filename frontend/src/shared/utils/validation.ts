export const NON_NEGATIVE_MONEY_REGEX = /^\d{1,10}(?:\.\d{1,2})?$/
export const NON_NEGATIVE_QTY_REGEX = /^\d{1,9}(?:\.\d{1,3})?$/
export const ZERO_ONLY_REGEX = /^0+(?:\.0+)?$/

export function isNonNegativeMoney(value: string): boolean {
  return NON_NEGATIVE_MONEY_REGEX.test(value.trim())
}

export function isNonNegativeQty(value: string): boolean {
  return NON_NEGATIVE_QTY_REGEX.test(value.trim())
}

export function isPositiveQty(value: string): boolean {
  const trimmed = value.trim()
  return NON_NEGATIVE_QTY_REGEX.test(trimmed) && !ZERO_ONLY_REGEX.test(trimmed)
}

export function isZeroDecimalString(value: string): boolean {
  const trimmed = value.trim().replace(/^[+-]/, '')
  return trimmed === '' || ZERO_ONLY_REGEX.test(trimmed)
}
