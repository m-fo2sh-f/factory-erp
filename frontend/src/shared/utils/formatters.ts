function roundDecimalStringHalfUp(
  raw: string | number,
  scale: number,
): { sign: '' | '-'; integerPart: string; fractionPart: string } | null {
  const text = String(raw).trim()
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) {
    return null
  }

  const isNegative = text.startsWith('-')
  const unsigned = isNegative || text.startsWith('+') ? text.slice(1) : text
  const [rawInt = '0', rawFrac = ''] = unsigned.split('.', 2)

  const intDigits = (rawInt.replace(/^0+/, '') || '0').split('').map(Number)
  const paddedFrac = rawFrac.padEnd(scale + 1, '0')
  const keptDigits = scale === 0 ? [] : paddedFrac.slice(0, scale).split('').map(Number)
  const nextDigit = Number(paddedFrac[scale] ?? '0')

  if (nextDigit >= 5) {
    let carry = 1
    for (let i = keptDigits.length - 1; i >= 0 && carry > 0; i -= 1) {
      const sum = (keptDigits[i] ?? 0) + carry
      keptDigits[i] = sum % 10
      carry = Math.floor(sum / 10)
    }

    for (let i = intDigits.length - 1; i >= 0 && carry > 0; i -= 1) {
      const sum = (intDigits[i] ?? 0) + carry
      intDigits[i] = sum % 10
      carry = Math.floor(sum / 10)
    }

    if (carry > 0) {
      intDigits.unshift(carry)
    }
  }

  const integerPart = intDigits.join('')
  const fractionPart = keptDigits.join('')
  const isAllZero = /^0+$/.test(integerPart) && (fractionPart === '' || /^0+$/.test(fractionPart))

  return {
    sign: isNegative && !isAllZero ? '-' : '',
    integerPart,
    fractionPart,
  }
}

function addThousandsSeparators(integerPart: string): string {
  return integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function formatMoney(value: string | number): string {
  const rounded = roundDecimalStringHalfUp(value, 2)
  if (!rounded) {
    return '0.00'
  }

  return `${rounded.sign}${addThousandsSeparators(rounded.integerPart)}.${rounded.fractionPart}`
}

export function formatQty(value: string | number): string {
  const rounded = roundDecimalStringHalfUp(value, 3)
  if (!rounded) {
    return '0'
  }

  const trimmedFraction = rounded.fractionPart.replace(/0+$/, '')
  const formattedInt = addThousandsSeparators(rounded.integerPart)

  return trimmedFraction ? `${rounded.sign}${formattedInt}.${trimmedFraction}` : `${rounded.sign}${formattedInt}`
}

export function formatArabicDate(dateString: string): string {
  if (!dateString) {
    return ''
  }

  const datePart = dateString.trim().split(/[T ]/)[0] ?? ''
  const parts = datePart.split('-')
  if (parts.length === 3 && parts[0]?.length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`
  }

  return dateString
}
