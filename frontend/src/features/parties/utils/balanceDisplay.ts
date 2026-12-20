import { formatMoney } from '../../../shared/utils/formatters'
import { isZeroDecimalString } from '../../../shared/utils/validation'
import type { PartyType } from '../types'

export interface BalanceDisplay {
  formattedAbs: string
  caption: string
  badgeClass: string
}

export function getPartyBalanceDisplay(type: PartyType, rawBalance: string): BalanceDisplay {
  if (isZeroDecimalString(rawBalance)) {
    return {
      formattedAbs: '0.00',
      caption: 'حساب خالص',
      badgeClass: 'text-slate-500',
    }
  }

  const isNegative = rawBalance.trim().startsWith('-')
  const unsigned = isNegative ? rawBalance.trim().slice(1) : rawBalance.trim()
  const formattedAbs = formatMoney(unsigned)

  if (type === 'trader') {
    return isNegative
      ? { formattedAbs, caption: 'له رصيد عندنا', badgeClass: 'text-emerald-800' }
      : { formattedAbs, caption: 'لنا عنده', badgeClass: 'text-slate-700' }
  }

  return isNegative
    ? { formattedAbs, caption: 'لنا رصيد عنده', badgeClass: 'text-emerald-800' }
    : { formattedAbs, caption: 'علينا ليه', badgeClass: 'text-amber-800' }
}
