import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../auth/hooks/useAuth'
import { fetchPurchaseInvoices } from '../api/purchasesApi'
import type { PurchaseInvoicesFilters } from '../types'

export function usePurchaseInvoicesQuery(filters: PurchaseInvoicesFilters) {
  const { factoryKey } = useAuth()

  return useQuery({
    queryKey: ['purchase-invoices', factoryKey, filters],
    queryFn: ({ signal }) => fetchPurchaseInvoices(filters, signal),
    enabled: Boolean(factoryKey),
  })
}
