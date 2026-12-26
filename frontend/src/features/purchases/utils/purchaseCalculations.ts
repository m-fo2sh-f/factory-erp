import {
  addDecimal,
  compareDecimal,
  mulDecimal,
  subDecimal,
} from '../../../shared/utils/decimalCalc'
import { formatQty } from '../../../shared/utils/formatters'
import { isNonNegativeMoney, isNonNegativeQty } from '../../../shared/utils/validation'
import type { ItemType, ItemUnit } from '../../catalog/types'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import type { PurchaseInvoice } from '../types'

export interface PurchaseFormLine {
  item_id: string
  item_label?: string
  item_type?: ItemType
  item_unit?: ItemUnit
  default_cost_price?: string
  rolls_count: string
  gross_quantity: string
  tare_weight: string
  unit_price: string
  custom_subtotal: string
}

export function todayIso(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function createEmptyPurchaseLine(): PurchaseFormLine {
  return {
    item_id: '',
    rolls_count: '',
    gross_quantity: '',
    tare_weight: '',
    unit_price: '',
    custom_subtotal: '',
  }
}

function cleanQtyInput(raw: string): string {
  return formatQty(raw).replace(/,/g, '')
}

export function linesFromCopiedInvoice(source: PurchaseInvoice | null): PurchaseFormLine[] {
  if (!source || source.items.length === 0) {
    return [createEmptyPurchaseLine()]
  }

  return source.items.map((line) => {
    const autoSubtotal = mulDecimal(line.quantity, line.unit_price, 2)
    const hasCustomRounding = compareDecimal(line.subtotal, autoSubtotal, 2) !== 0

    return {
      item_id: String(line.item_id),
      item_label: `${line.item_name} (${ITEM_SHORT_UNIT_LABELS[line.item_unit]})`,
      item_type: line.item_type,
      item_unit: line.item_unit,
      rolls_count: line.rolls_count !== null ? String(line.rolls_count) : '',
      gross_quantity: cleanQtyInput(line.gross_quantity),
      tare_weight: compareDecimal(line.tare_weight, '0', 3) > 0 ? cleanQtyInput(line.tare_weight) : '',
      unit_price: line.unit_price,
      custom_subtotal: hasCustomRounding ? line.subtotal : '',
    }
  })
}

export function computeLinePreview(line: PurchaseFormLine): {
  netQty: string
  autoSubtotal: string
  effectiveSubtotal: string
} {
  const hasGross = line.gross_quantity.trim() !== '' && isNonNegativeQty(line.gross_quantity)
  const tare = line.tare_weight.trim() !== '' && isNonNegativeQty(line.tare_weight) ? line.tare_weight.trim() : '0'
  const netQty = hasGross ? subDecimal(line.gross_quantity.trim(), tare, 3) : '0.000'
  const hasPrice = line.unit_price.trim() !== '' && isNonNegativeMoney(line.unit_price)
  const autoSubtotal =
    hasGross && hasPrice && compareDecimal(netQty, '0', 3) > 0
      ? mulDecimal(netQty, line.unit_price.trim(), 2)
      : '0.00'
  const hasCustom = line.custom_subtotal.trim() !== '' && isNonNegativeMoney(line.custom_subtotal)
  const effectiveSubtotal = hasCustom ? addDecimal(line.custom_subtotal.trim(), '0', 2) : autoSubtotal

  return { netQty, autoSubtotal, effectiveSubtotal }
}
