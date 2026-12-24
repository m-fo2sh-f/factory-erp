import type { ItemUnit } from '../catalog/types'
import type { ImmediatePaymentMethod, PurchaseInvoiceStatus } from '../purchases/types'

export type SalesStockBucket = 'normal' | 'damaged'

export interface SalesInvoiceLine {
  id: number
  item_id: number
  item_name: string | null
  item_unit: ItemUnit | null
  stock_bucket: SalesStockBucket
  quantity: string
  unit_price: string
  subtotal: string
  cogs_amount: string
}

export interface SalesInvoice {
  id: number
  invoice_number: string
  party_id: number
  trader_name: string
  trader_phone: string | null
  invoice_date: string
  packages_count: number | null
  subtotal: string
  discount: string
  total_amount: string
  paid_amount: string
  remaining_amount: string
  previous_balance_snapshot: string
  total_with_previous: string
  total_cogs: string
  status: PurchaseInvoiceStatus
  notes: string | null
  items: SalesInvoiceLine[]
}

export interface SalesInvoicesSummary {
  posted_count: number
  cancelled_count: number
  total_posted_amount: string
  total_cogs: string
}

export interface SalesInvoicesFilters {
  party_id?: number
  status?: PurchaseInvoiceStatus
  search?: string
  page?: number
  per_page?: number
}

export interface CreateSalesInvoicePayload {
  party_id: number
  invoice_date: string
  packages_count: number | null
  discount: string
  paid_amount: string
  payment_method: ImmediatePaymentMethod
  cheque_amount?: string
  cheque_number?: string | null
  cheque_due_date?: string | null
  notes: string | null
  items: {
    item_id: number
    stock_bucket: SalesStockBucket
    quantity: string
    total_pieces?: number
    price_mode?: 'piece' | 'dozen'
    unit_price: string
  }[]
}

export const STOCK_BUCKET_LABELS: Record<SalesStockBucket, string> = {
  normal: 'سليم',
  damaged: 'فرز تاني / توالف',
}
