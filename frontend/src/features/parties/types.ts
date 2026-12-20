export type PartyType = 'trader' | 'supplier'
export type SupplierCategory = 'fabric' | 'supplies' | 'general'
export type OpeningBalanceDirection = 'normal' | 'reverse'

export interface PartyItem {
  id: number
  name: string
  phone: string | null
  address: string | null
  type: PartyType
  supplier_category: SupplierCategory | null
  opening_balance: string
  current_balance: string
  notes: string | null
  is_active: boolean
}

export interface PartiesSummary {
  total_traders_balance: string
  total_suppliers_balance: string
}

export interface PartyListFilters {
  type?: PartyType
  supplier_category?: SupplierCategory
  search?: string
  active_only?: boolean
  page?: number
  per_page?: number
}

interface BasePartyPayload {
  name: string
  phone: string | null
  address: string | null
  supplier_category: SupplierCategory | null
  opening_balance?: string
  notes: string | null
  is_active: boolean
}

export interface CreatePartyPayload extends BasePartyPayload {
  type: PartyType
}

export type UpdatePartyPayload = BasePartyPayload

export const SUPPLIER_CATEGORY_LABELS: Record<SupplierCategory, string> = {
  fabric: 'مورد قماش',
  supplies: 'مورد مستلزمات وتغليف',
  general: 'مورد عام',
}
