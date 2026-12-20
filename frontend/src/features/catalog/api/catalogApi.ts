import { apiClient } from '../../../shared/api/client'
import type { ApiEnvelope, PaginatedWithSummaryEnvelope } from '../../../shared/api/types'
import type {
  CatalogItem,
  ItemListFilters,
  ItemsSummary,
  PackagingEntryPayload,
  SaveItemPayload,
} from '../types'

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

export async function createItemRequest(payload: SaveItemPayload): Promise<CatalogItem> {
  const response = await apiClient.post<ApiEnvelope<CatalogItem>>('/items', payload)
  return response.data.data
}

export async function updateItemRequest(
  id: number,
  payload: SaveItemPayload,
): Promise<CatalogItem> {
  const response = await apiClient.put<ApiEnvelope<CatalogItem>>(`/items/${id}`, payload)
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
