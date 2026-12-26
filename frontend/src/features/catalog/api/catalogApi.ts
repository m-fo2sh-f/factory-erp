import { apiClient } from '../../../shared/api/client'
import type { ApiEnvelope, PaginatedWithSummaryEnvelope } from '../../../shared/api/types'
import type {
  CatalogItem,
  CatalogItemDetail,
  ItemListFilters,
  ItemsSummary,
  PackagingEntryPayload,
  SaveItemPayload,
} from '../types'

export async function fetchItemDetail(
  id: number,
  signal?: AbortSignal,
): Promise<CatalogItemDetail> {
  const response = await apiClient.get<ApiEnvelope<CatalogItemDetail>>(`/items/${id}`, { signal })
  return response.data.data
}

export async function fetchItems(
  filters: ItemListFilters,
  signal?: AbortSignal,
): Promise<PaginatedWithSummaryEnvelope<CatalogItem, ItemsSummary>> {
  const response = await apiClient.get<PaginatedWithSummaryEnvelope<CatalogItem, ItemsSummary>>(
    '/items',
    { params: filters, signal },
  )
  return response.data
}

export async function createItemRequest(
  payload: SaveItemPayload,
  idempotencyKey?: string,
): Promise<CatalogItem> {
  const response = await apiClient.post<ApiEnvelope<CatalogItem>>(
    '/items',
    payload,
    idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : undefined,
  )
  return response.data.data
}

export async function updateItemRequest(
  id: number,
  payload: SaveItemPayload,
  idempotencyKey?: string,
): Promise<CatalogItem> {
  const response = await apiClient.put<ApiEnvelope<CatalogItem>>(
    `/items/${id}`,
    payload,
    idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : undefined,
  )
  return response.data.data
}

export async function syncItemPackagingRequest(
  id: number,
  items: PackagingEntryPayload[],
): Promise<CatalogItem> {
  const response = await apiClient.put<ApiEnvelope<CatalogItem>>(`/items/${id}/packaging`, {
    items,
  })
  return response.data.data
}
