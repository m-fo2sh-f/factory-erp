import type { ItemType, ItemUnit } from '../catalog/types'

export type PurchaseInvoiceStatus = 'posted' | 'cancelled'
export type ImmediatePaymentMethod = 'cash' | 'bank' | 'instapay'

export interface PurchaseInvoiceLine {
  id: number
  item_id: number
  item_name: string
  item_unit: ItemUnit
  item_type: ItemType
  rolls_count: number | null
  gross_quantity: string
  tare_weight: string
  quantity: string
  unit_price: string
  subtotal: string
}

export interface PurchaseInvoice {
  id: number
  invoice_number: string
  supplier_invoice_ref: string | null
  party_id: number
  supplier_name: string
  supplier_phone: string | null
  invoice_date: string
  subtotal: string
  discount: string
  total_amount: string
  paid_amount: string
  remaining_amount: string
  previous_balance_snapshot: string
  total_with_previous: string
  status: PurchaseInvoiceStatus
  notes: string | null
  items: PurchaseInvoiceLine[]
  created_at: string | null
}

export interface PurchaseInvoicesSummary {
  posted_count: number
  cancelled_count: number
  total_posted_amount: string
}

export interface PurchaseInvoicesFilters {
  party_id?: number
  status?: PurchaseInvoiceStatus
  from?: string
  to?: string
  search?: string
  page?: number
  per_page?: number
}

export interface CreatePurchaseInvoiceLinePayload {
  item_id: number
  rolls_count: number | null
  gross_quantity: string
  tare_weight: string
  unit_price: string
  subtotal: string | null
}

export interface CreatePurchaseInvoicePayload {
  party_id: number
  supplier_invoice_ref: string | null
  invoice_date: string
  discount: string
  paid_amount: string
  payment_method: ImmediatePaymentMethod
  cheque_amount?: string
  cheque_number?: string | null
  cheque_due_date?: string | null
  notes: string | null
  items: CreatePurchaseInvoiceLinePayload[]
}

export const PAYMENT_METHOD_LABELS: Record<ImmediatePaymentMethod, string> = {
  cash: 'نقدي (كاش)',
  bank: 'تحويل بنكي',
  instapay: 'إنستاباي',
}

export const PURCHASE_STATUS_LABELS: Record<PurchaseInvoiceStatus, string> = {
  posted: 'معتمدة',
  cancelled: 'ملغاة',
}
