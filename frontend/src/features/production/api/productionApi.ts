import { apiClient } from '../../../shared/api/client'
import type { ApiEnvelope, PaginatedEnvelope } from '../../../shared/api/types'
import type {
  ProductionBatch,
  ShopFloorIssue,
  StockAdjustment,
  StockAdjustmentType,
  StockMovementItem,
} from '../types'

export async function fetchProductionBatches(page = 1, signal?: AbortSignal) {
  const res = await apiClient.get<PaginatedEnvelope<ProductionBatch>>('/production-batches', {
    params: { page, per_page: 25 },
    signal,
  })
  return res.data
}

export async function createProductionBatchRequest(payload: {
  finished_item_id: number
  produced_quantity: string
  waste_kg: string
  batch_date: string
  notes: string | null
  materials: { item_id: number; quantity_used: string }[]
}) {
  const res = await apiClient.post<ApiEnvelope<ProductionBatch>>('/production-batches', payload)
  return res.data.data
}

export async function cancelProductionBatchRequest(id: number) {
  const res = await apiClient.post<ApiEnvelope<ProductionBatch>>(`/production-batches/${id}/cancel`)
  return res.data.data
}

export async function fetchShopFloorIssues(page = 1, signal?: AbortSignal) {
  const res = await apiClient.get<PaginatedEnvelope<ShopFloorIssue>>('/shop-floor-issues', {
    params: { page, per_page: 25 },
    signal,
  })
  return res.data
}

export async function createShopFloorIssueRequest(payload: {
  issue_date: string
  notes: string | null
  items: { item_id: number; quantity: string }[]
}) {
  const res = await apiClient.post<ApiEnvelope<ShopFloorIssue>>('/shop-floor-issues', payload)
  return res.data.data
}

export async function cancelShopFloorIssueRequest(id: number) {
  const res = await apiClient.post<ApiEnvelope<ShopFloorIssue>>(`/shop-floor-issues/${id}/cancel`)
  return res.data.data
}

export async function fetchStockAdjustments(page = 1, signal?: AbortSignal) {
  const res = await apiClient.get<PaginatedEnvelope<StockAdjustment>>('/stock-adjustments', {
    params: { page, per_page: 25 },
    signal,
  })
  return res.data
}

export async function createStockAdjustmentRequest(payload: {
  item_id: number
  adjustment_type: StockAdjustmentType
  quantity: string
  unit_cost: string | null
  adjustment_date: string
  notes: string | null
}) {
  const res = await apiClient.post<ApiEnvelope<StockAdjustment>>('/stock-adjustments', payload)
  return res.data.data
}

export async function cancelStockAdjustmentRequest(id: number) {
  const res = await apiClient.post<ApiEnvelope<StockAdjustment>>(`/stock-adjustments/${id}/cancel`)
  return res.data.data
}

export async function fetchItemMovements(
  itemId: number,
  bucket?: 'normal' | 'damaged',
  signal?: AbortSignal,
) {
  const res = await apiClient.get<PaginatedEnvelope<StockMovementItem>>(
    `/items/${itemId}/movements`,
    { params: { stock_bucket: bucket, per_page: 50 }, signal },
  )
  return res.data
}
