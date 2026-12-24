function parseToScaledBigInt(raw: string, scale: number): bigint | null {
  const trimmed = raw.trim()
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) {
    return null
  }

  const isNegative = trimmed.startsWith('-')
  const unsigned = isNegative || trimmed.startsWith('+') ? trimmed.slice(1) : trimmed
  const [intPart = '0', fracPart = ''] = unsigned.split('.', 2)

  const paddedFrac = fracPart.padEnd(scale + 1, '0')
  const keptFrac = scale === 0 ? '' : paddedFrac.slice(0, scale)
  const roundDigit = Number(paddedFrac[scale] ?? '0')

  let scaled = BigInt(`${intPart || '0'}${keptFrac}`)
  if (roundDigit >= 5) {
    scaled += 1n
  }

  return isNegative && scaled !== 0n ? -scaled : scaled
}

function formatScaledBigInt(value: bigint, scale: number): string {
  const isNegative = value < 0n
  const abs = isNegative ? -value : value
  const digits = abs.toString().padStart(scale + 1, '0')
  const intPart = scale === 0 ? digits : digits.slice(0, digits.length - scale)
  const fracPart = scale === 0 ? '' : digits.slice(digits.length - scale)

  return `${isNegative ? '-' : ''}${intPart}${scale === 0 ? '' : `.${fracPart}`}`
}

export function addDecimal(left: string, right: string, scale: number): string {
  const a = parseToScaledBigInt(left, scale) ?? 0n
  const b = parseToScaledBigInt(right, scale) ?? 0n
  return formatScaledBigInt(a + b, scale)
}

export function subDecimal(left: string, right: string, scale: number): string {
  const a = parseToScaledBigInt(left, scale) ?? 0n
  const b = parseToScaledBigInt(right, scale) ?? 0n
  return formatScaledBigInt(a - b, scale)
}

export function mulDecimal(left: string, right: string, outputScale: number): string {
  if (!Number.isInteger(outputScale) || outputScale < 0 || outputScale > 12) {
    throw new RangeError('outputScale must be an integer between 0 and 12')
  }
  const a = parseToScaledBigInt(left, 6) ?? 0n
  const b = parseToScaledBigInt(right, 6) ?? 0n
  const rawProduct = a * b // scale 12
  const shift = 12 - outputScale

  const isNegative = rawProduct < 0n
  const abs = isNegative ? -rawProduct : rawProduct
  const divisor = 10n ** BigInt(shift)
  const half = divisor / 2n
  const rounded = (abs + half) / divisor

  return formatScaledBigInt(isNegative && rounded !== 0n ? -rounded : rounded, outputScale)
}

export function divDecimal(left: string, right: string, outputScale: number): string {
  if (!Number.isInteger(outputScale) || outputScale < 0 || outputScale > 12) {
    throw new RangeError('outputScale must be an integer between 0 and 12')
  }
  const a = parseToScaledBigInt(left, 6) ?? 0n
  const b = parseToScaledBigInt(right, 6) ?? 0n
  if (b === 0n) {
    return formatScaledBigInt(0n, outputScale)
  }
  const isNegative = (a < 0n) !== (b < 0n)
  const absA = (a < 0n ? -a : a) * 10n ** BigInt(outputScale)
  const absB = b < 0n ? -b : b
  const quotient = absA / absB
  const remainder = absA % absB
  const rounded = remainder * 2n >= absB ? quotient + 1n : quotient

  return formatScaledBigInt(isNegative && rounded !== 0n ? -rounded : rounded, outputScale)
}

export function sumDecimal(values: string[], scale: number): string {
  let total = 0n
  for (const val of values) {
    total += parseToScaledBigInt(val, scale) ?? 0n
  }
  return formatScaledBigInt(total, scale)
}

export function compareDecimal(left: string, right: string, scale = 6): number {
  const a = parseToScaledBigInt(left, scale) ?? 0n
  const b = parseToScaledBigInt(right, scale) ?? 0n
  if (a === b) return 0
  return a > b ? 1 : -1
}
