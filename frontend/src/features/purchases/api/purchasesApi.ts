import { apiClient } from '../../../shared/api/client'
import type { ApiEnvelope, PaginatedWithSummaryEnvelope } from '../../../shared/api/types'
import type {
  CreatePurchaseInvoicePayload,
  PurchaseInvoice,
  PurchaseInvoicesFilters,
  PurchaseInvoicesSummary,
} from '../types'

export async function fetchPurchaseInvoices(
  filters: PurchaseInvoicesFilters,
  signal?: AbortSignal,
): Promise<PaginatedWithSummaryEnvelope<PurchaseInvoice, PurchaseInvoicesSummary>> {
  const response = await apiClient.get<
    PaginatedWithSummaryEnvelope<PurchaseInvoice, PurchaseInvoicesSummary>
  >('/purchase-invoices', {
    params: filters,
    signal,
  })
  return response.data
}

export async function createPurchaseInvoiceRequest(
  payload: CreatePurchaseInvoicePayload,
  idempotencyKey?: string,
): Promise<PurchaseInvoice> {
  const response = await apiClient.post<ApiEnvelope<PurchaseInvoice>>('/purchase-invoices', payload, {
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  })
  return response.data.data
}

export async function cancelPurchaseInvoiceRequest(
  invoiceId: number,
  idempotencyKey?: string,
): Promise<PurchaseInvoice> {
  const response = await apiClient.post<ApiEnvelope<PurchaseInvoice>>(
    `/purchase-invoices/${invoiceId}/cancel`,
    undefined,
    { headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined },
  )
  return response.data.data
}

export async function fetchSupplierLastPrice(
  partyId: number,
  itemId: number,
): Promise<{ unit_price: string; source: string }> {
  const response = await apiClient.get<ApiEnvelope<{ unit_price: string; source: string }>>(
    `/parties/${partyId}/last-price`,
    { params: { item_id: itemId } },
  )
  return response.data.data
}
