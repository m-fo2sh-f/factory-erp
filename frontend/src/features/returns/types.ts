import type { ItemUnit } from '../catalog/types'

export type ReturnType = 'sales_return' | 'purchase_return'

export interface ReturnDocLine {
  id: number
  item_id: number
  item_name: string
  item_unit: ItemUnit
  quantity: string
  unit_price: string
  subtotal: string
  unit_cost?: string
  cogs_amount?: string
  cost_source?: string | null
  condition: 'good' | 'damaged'
}

export interface ReturnDoc {
  id: number
  return_number: string
  type: ReturnType
  party_id: number
  party_name: string
  original_invoice_id: number | null
  is_legacy: boolean
  legacy_reason: string | null
  return_date: string
  total_amount: string
  refunded_amount: string
  status: 'posted' | 'cancelled'
  notes: string | null
  items: ReturnDocLine[]
}

export interface ReturnableLine {
  line_id: number
  item_id: number
  item_name: string
  item_code: string
  item_unit: ItemUnit
  original_qty: string
  returned_qty: string
  returnable_qty: string
  net_unit_price: string
  lot_id: number | null
  lot_remaining_qty: string | null
}

export interface ReturnableInvoice {
  id: number
  invoice_number: string
  invoice_date: string
  total_amount: string
  lines: ReturnableLine[]
}
