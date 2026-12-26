import { apiClient, createIdempotencyKey } from '../../../shared/api/client'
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

export async function createPartyRequest(
  payload: CreatePartyPayload,
  idempotencyKey?: string,
): Promise<PartyItem> {
  const response = await apiClient.post<ApiEnvelope<PartyItem>>('/parties', payload, {
    headers: { 'Idempotency-Key': idempotencyKey ?? createIdempotencyKey() },
  })
  return response.data.data
}

export async function updatePartyRequest(
  id: number,
  payload: UpdatePartyPayload,
  idempotencyKey?: string,
): Promise<PartyItem> {
  const response = await apiClient.put<ApiEnvelope<PartyItem>>(`/parties/${id}`, payload, {
    headers: { 'Idempotency-Key': idempotencyKey ?? createIdempotencyKey() },
  })
  return response.data.data
}
