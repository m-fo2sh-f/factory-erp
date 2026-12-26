export type ItemType = 'fabric' | 'supply' | 'finished'
export type ItemUnit = 'kg' | 'piece' | 'dozen' | 'pack' | 'cone'

export interface ItemPackagingDefault {
  id: number
  supply_item_id: number
  supply_item_name: string | null
  supply_item_unit: ItemUnit | null
  qty_per_piece: string
}

export interface CatalogItem {
  id: number
  code: string
  name: string
  type: ItemType
  unit: ItemUnit
  pieces_per_unit: number
  description: string | null
  current_stock: string
  damaged_stock: string
  min_stock: string
  is_low_stock: boolean
  default_cost_price: string
  weighted_avg_cost?: string | null
  latest_lot_cost?: string | null
  default_sale_price: string | null
  is_active: boolean
  packaging_defaults?: ItemPackagingDefault[]
}

export interface ItemsSummary {
  total_items: number
  low_stock_count: number
  fabric_count: number
  supply_count: number
  finished_count: number
}

export interface ItemListFilters {
  type?: ItemType
  exclude_type?: ItemType
  search?: string
  low_stock?: boolean
  active_only?: boolean
  page?: number
  per_page?: number
}

export interface SaveItemPayload {
  code: string | null
  name: string
  type: ItemType
  unit: ItemUnit
  description: string | null
  min_stock: string
  default_cost_price: string
  weighted_avg_cost?: string | null
  latest_lot_cost?: string | null
  default_sale_price: string | null
  is_active: boolean
}

export interface PackagingEntryPayload {
  supply_item_id: number
  qty_per_piece: string
}

export interface StockLotSummary {
  id: number
  party_id: number | null
  supplier_name: string | null
  source_type: 'purchase' | 'opening' | 'production' | 'sales_return' | 'adjustment'
  rolls_count: number | null
  unit_cost: string
  initial_qty: string
  remaining_qty: string
  received_date: string
  notes: string | null
}

export interface CatalogItemDetail extends CatalogItem {
  stock_lots: StockLotSummary[]
}

export const ITEM_SHORT_UNIT_LABELS: Record<ItemUnit, string> = {
  kg: 'كيلو',
  piece: 'قطعة',
  dozen: 'دستة',
  pack: 'باكت',
  cone: 'كونة',
}

export const STOCK_LOT_SOURCE_LABELS: Record<StockLotSummary['source_type'], string> = {
  purchase: 'فاتورة شراء',
  opening: 'رصيد افتتاحي',
  production: 'تشغيل وتقفيل',
  sales_return: 'مرتجع تاجر',
  adjustment: 'تسوية جرد',
}

export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  fabric: 'قماش',
  supply: 'مستلزمات وتغليف',
  finished: 'منتج تام',
}

export const ITEM_UNIT_LABELS: Record<ItemUnit, string> = {
  kg: 'كيلو',
  piece: 'قطعة',
  dozen: 'دستة (12 قطعة)',
  pack: 'باكت',
  cone: 'كونة / بكرة',
}
