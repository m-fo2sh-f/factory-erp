import type { ItemUnit } from '../catalog/types'

export type ProductionStatus = 'posted' | 'cancelled'
export type StockAdjustmentType =
  | 'count_correction'
  | 'opening_stock'
  | 'repair_to_normal'
  | 'damaged_writeoff'

export interface ProductionMaterialLine {
  id: number
  item_id: number
  item_name: string | null
  item_unit: ItemUnit | null
  quantity_used: string
  total_cost: string
  preferred_lot_id: number | null
}

export interface ProductionBatch {
  id: number
  batch_code: string
  finished_item_id: number
  finished_item_name: string
  finished_item_unit: ItemUnit
  produced_quantity: string
  waste_kg: string
  total_material_cost: string
  unit_cost: string
  batch_date: string
  status: ProductionStatus
  notes: string | null
  materials: ProductionMaterialLine[]
}

export interface ShopFloorIssueLine {
  id: number
  item_id: number
  item_name: string | null
  item_unit: ItemUnit | null
  quantity: string
  total_cost: string
  preferred_lot_id: number | null
}

export interface ShopFloorIssue {
  id: number
  issue_number: string
  issue_date: string
  status: ProductionStatus
  notes: string | null
  items: ShopFloorIssueLine[]
}

export interface StockAdjustment {
  id: number
  adjustment_number: string
  item_id: number
  item_name: string
  item_unit: ItemUnit
  stock_bucket: 'normal' | 'damaged'
  adjustment_type: StockAdjustmentType
  system_qty_before: string
  actual_qty_after: string
  diff_qty: string
  unit_cost: string
  total_cost: string
  party_id: number | null
  supplier_name: string | null
  adjustment_date: string
  status: ProductionStatus
  notes: string | null
}

export interface StockMovementItem {
  id: number
  item_id: number
  stock_lot_id: number | null
  stock_bucket: 'normal' | 'damaged'
  direction: 'in' | 'out'
  quantity: string
  unit_cost: string
  stock_after: string
  reference_type: string
  reference_id: number
  notes: string | null
  created_at: string | null
}

export const ADJUSTMENT_TYPE_LABELS: Record<StockAdjustmentType, string> = {
  count_correction: 'تسوية جرد فعلية',
  opening_stock: 'رصيد افتتاحي للمخزن',
  repair_to_normal: 'إصلاح توالف للسليم',
  damaged_writeoff: 'إعدام توالف',
}

export const MOVEMENT_REFERENCE_LABELS: Record<string, string> = {
  purchase_invoice: 'فاتورة شراء',
  purchase_invoice_cancel: 'إلغاء فاتورة شراء',
  production_batch: 'تقفيل شيفت',
  production_batch_cancel: 'إلغاء تقفيل شيفت',
  shop_floor_issue: 'صرف للصالة',
  shop_floor_issue_cancel: 'إلغاء صرف للصالة',
  stock_adjustment: 'تسوية مخزن',
  stock_adjustment_cancel: 'إلغاء تسوية مخزن',
  sales_invoice: 'فاتورة بيع',
  sales_invoice_cancel: 'إلغاء فاتورة بيع',
  return: 'مرتجع',
  return_cancel: 'إلغاء مرتجع',
}
