export const NON_NEGATIVE_MONEY_REGEX = /^\d{1,10}(?:\.\d{1,2})?$/
export const NON_NEGATIVE_QTY_REGEX = /^\d{1,9}(?:\.\d{1,3})?$/
export const WHOLE_POSITIVE_INT_REGEX = /^[1-9]\d{0,8}$/
export const ZERO_ONLY_REGEX = /^0+(?:\.0+)?$/

const ARABIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
}

export function normalizeDigitsToAscii(value: string): string {
  return value
    .replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGIT_MAP[ch] ?? ch)
    .replace(/٫/g, '.')
    .replace(/٬/g, '')
}

export function isNonNegativeMoney(value: string): boolean {
  return NON_NEGATIVE_MONEY_REGEX.test(value.trim())
}

export function isPositiveMoney(value: string): boolean {
  const trimmed = value.trim()
  return NON_NEGATIVE_MONEY_REGEX.test(trimmed) && !ZERO_ONLY_REGEX.test(trimmed)
}

export function isNonNegativeQty(value: string): boolean {
  return NON_NEGATIVE_QTY_REGEX.test(value.trim())
}

export function isPositiveQty(value: string): boolean {
  const trimmed = value.trim()
  return NON_NEGATIVE_QTY_REGEX.test(trimmed) && !ZERO_ONLY_REGEX.test(trimmed)
}

export function isWholePositiveQty(value: string): boolean {
  return WHOLE_POSITIVE_INT_REGEX.test(value.trim().replace(/\.0{1,3}$/, ''))
}

export function isZeroDecimalString(value: string): boolean {
  const trimmed = value.trim().replace(/^[+-]/, '')
  return trimmed === '' || ZERO_ONLY_REGEX.test(trimmed)
}
