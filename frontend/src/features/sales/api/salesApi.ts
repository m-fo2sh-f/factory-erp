import { apiClient } from '../../../shared/api/client'
import type { ApiEnvelope, PaginatedWithSummaryEnvelope } from '../../../shared/api/types'
import type {
  CreateSalesInvoicePayload,
  SalesInvoice,
  SalesInvoicesFilters,
  SalesInvoicesSummary,
} from '../types'

export async function fetchSalesInvoices(
  filters: SalesInvoicesFilters,
  signal?: AbortSignal,
) {
  const res = await apiClient.get<PaginatedWithSummaryEnvelope<SalesInvoice, SalesInvoicesSummary>>(
    '/sales-invoices',
    { params: filters, signal },
  )
  return res.data
}

export async function createSalesInvoiceRequest(payload: CreateSalesInvoicePayload) {
  const res = await apiClient.post<ApiEnvelope<SalesInvoice>>('/sales-invoices', payload)
  return res.data.data
}

export async function cancelSalesInvoiceRequest(id: number) {
  const res = await apiClient.post<ApiEnvelope<SalesInvoice>>(`/sales-invoices/${id}/cancel`)
  return res.data.data
}
