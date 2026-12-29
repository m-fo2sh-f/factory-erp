import { formatMoney } from '../../../shared/utils/formatters'
import { isZeroDecimalString } from '../../../shared/utils/validation'
import type { PartyType } from '../types'

export interface BalanceDisplay {
  formattedAbs: string
  caption: string
  formalCaption: string
  badgeClass: string
}

export function getPartyBalanceDisplay(type: PartyType, rawBalance: string): BalanceDisplay {
  if (isZeroDecimalString(rawBalance)) {
    return {
      formattedAbs: '0.00',
      caption: 'حساب خالص',
      formalCaption: 'حساب خالص',
      badgeClass: 'text-slate-500',
    }
  }

  const isNegative = rawBalance.trim().startsWith('-')
  const unsigned = isNegative ? rawBalance.trim().slice(1) : rawBalance.trim()
  const formattedAbs = formatMoney(unsigned)

  if (type === 'trader') {
    return isNegative
      ? {
          formattedAbs,
          caption: 'رصيد دائن للتاجر',
          formalCaption: 'رصيد دائن للتاجر',
          badgeClass: 'text-emerald-800',
        }
      : {
          formattedAbs,
          caption: 'مستحق للمصنع',
          formalCaption: 'المستحق للمصنع',
          badgeClass: 'text-slate-700',
        }
  }

  return isNegative
    ? {
        formattedAbs,
        caption: 'رصيد دائن للمصنع',
        formalCaption: 'رصيد دائن للمصنع',
        badgeClass: 'text-emerald-800',
      }
    : {
        formattedAbs,
        caption: 'مستحق للمورد',
        formalCaption: 'المستحق للمورد',
        badgeClass: 'text-amber-800',
      }
}
