import { formatArabicDate } from '../../../shared/utils/formatters'
import type { PartyItem } from '../../parties/types'
import { getPartyBalanceDisplay } from '../../parties/utils/balanceDisplay'
import type { FactorySettings } from '../../settings/types'
import type { LedgerResponse } from './ledgerFormat'

export function formatEgyptianWhatsAppPhone(phone: string | null | undefined): string | null {
  if (!phone) return null
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 10) return null

  if (digits.startsWith('0020') && digits.length >= 13) {
    return digits.slice(2)
  }
  if (digits.startsWith('20') && digits.length >= 12) {
    return digits
  }
  if (digits.startsWith('0') && digits.length === 11) {
    return `2${digits}`
  }
  if (digits.startsWith('1') && digits.length === 10) {
    return `20${digits}`
  }

  return digits
}

export function formatStatementPeriodLabel(from: string, to: string): string {
  if (from && to) {
    return `من ${formatArabicDate(from)} إلى ${formatArabicDate(to)}`
  }
  if (from) {
    return `من ${formatArabicDate(from)} حتى تاريخه`
  }
  if (to) {
    return `حتى ${formatArabicDate(to)}`
  }
  return 'كامل الحساب'
}

export function buildWhatsAppCaption(
  party: PartyItem,
  ledger: LedgerResponse,
  settings: FactorySettings | null,
  from: string,
  to: string,
): string {
  const factoryName = settings?.factory_name || 'مصنع الطنطاوي'
  const balance = getPartyBalanceDisplay(party.type, ledger.closing_balance)
  const period = formatStatementPeriodLabel(from, to)

  return [
    `تحية طيبة ${party.name}،`,
    `مرفق كشف الحساب من ${factoryName} (${period}).`,
    `إجمالي الحساب: ${balance.formattedAbs} جنيه (${balance.caption}).`,
  ].join('\n')
}

export function buildWhatsAppUrl(waPhone: string, caption: string): string {
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(caption)}`
}

export function buildStatementFileName(
  partyName: string,
  from: string,
  to: string,
  pageNumber?: number,
  totalPages?: number,
): string {
  const safeName = partyName.trim().replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40) || 'party'
  const range = from || to ? `_${from || 'start'}_${to || 'now'}` : ''
  const pageSuffix = totalPages && totalPages > 1 && pageNumber ? `_p${pageNumber}-of-${totalPages}` : ''
  return `كشف-حساب-${safeName}${range}${pageSuffix}.png`
}
