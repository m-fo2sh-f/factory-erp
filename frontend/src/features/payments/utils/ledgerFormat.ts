import { formatMoney, formatQty } from '../../../shared/utils/formatters'
import { ITEM_SHORT_UNIT_LABELS, type ItemUnit } from '../../catalog/types'

export interface LedgerEntryLine {
  item_name: string
  unit: string
  quantity: string
  unit_price: string
  subtotal: string
  rolls_count: number | null
  condition: string | null
}

export interface LedgerPaymentMeta {
  method: string
  kind: string
  cheque_number: string | null
  due_date: string | null
  notes: string | null
}

export interface LedgerEntry {
  id: number
  transaction_date: string
  entry_type: string
  reference_type: string | null
  reference_id: number | null
  reference_number: string | null
  addition: string
  deduction: string
  balance_after: string
  description: string
  lines: LedgerEntryLine[]
  payment_meta: LedgerPaymentMeta | null
}

export interface LedgerResponse {
  party: {
    id: number
    name: string
    phone: string | null
    type: 'supplier' | 'trader'
    current_balance: string
  }
  from: string | null
  to: string | null
  opening_balance: string
  total_additions: string
  total_deductions: string
  closing_balance: string
  entries: LedgerEntry[]
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'نقدي (كاش)',
  bank: 'تحويل بنكي',
  instapay: 'إنستاباي',
  cheque: 'شيك',
  discount: 'خصم تسوية',
}

export function formatLedgerUnit(unit: string): string {
  return ITEM_SHORT_UNIT_LABELS[unit as ItemUnit] ?? unit
}

export function formatLedgerEntryLine(line: LedgerEntryLine): string {
  const unitWord = formatLedgerUnit(line.unit)
  const qtyText = `${formatQty(line.quantity)} ${unitWord}`
  const rollsText = line.rolls_count ? ` (${line.rolls_count} توب)` : ''
  const condText = line.condition === 'damaged' ? ' [تالف]' : line.condition === 'good' ? ' [سليم]' : ''
  return `${line.item_name}: ${qtyText}${rollsText} × ${formatMoney(line.unit_price)}${condText}`
}

export function formatLedgerPaymentHint(meta: LedgerPaymentMeta | null): string | null {
  if (!meta) return null
  const methodLabel = PAYMENT_METHOD_LABELS[meta.method] ?? meta.method
  const parts = [methodLabel]
  if (meta.cheque_number) {
    parts.push(`رقم ${meta.cheque_number}`)
  }
  if (meta.notes && meta.notes.trim() !== '') {
    parts.push(meta.notes.trim())
  }
  return parts.join(' • ')
}
