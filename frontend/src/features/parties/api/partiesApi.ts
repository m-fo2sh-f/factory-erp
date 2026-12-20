import { apiClient } from '../../../shared/api/client'
import type { ApiEnvelope, PaginatedWithSummaryEnvelope } from '../../../shared/api/types'
import type {
  CreatePartyPayload,
  PartiesSummary,
  PartyItem,
  PartyListFilters,
  UpdatePartyPayload,
} from '../types'

export async function fetchParties(
  filters: PartyListFilters,
  signal?: AbortSignal,
): Promise<PaginatedWithSummaryEnvelope<PartyItem, PartiesSummary>> {
  const response = await apiClient.get<PaginatedWithSummaryEnvelope<PartyItem, PartiesSummary>>(
    '/parties',
    { params: filters, signal },
  )
  return response.data
}

export async function createPartyRequest(payload: CreatePartyPayload): Promise<PartyItem> {
  const response = await apiClient.post<ApiEnvelope<PartyItem>>('/parties', payload)
  return response.data.data
}

export async function updatePartyRequest(
  id: number,
  payload: UpdatePartyPayload,
): Promise<PartyItem> {
  const response = await apiClient.put<ApiEnvelope<PartyItem>>(`/parties/${id}`, payload)
  return response.data.data
}
