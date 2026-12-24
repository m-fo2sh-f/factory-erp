import type { QueryClient } from '@tanstack/react-query'

export async function invalidatePurchaseCaches(
  queryClient: QueryClient,
  factoryKey: string | null,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['purchase-invoices', factoryKey] }),
    queryClient.invalidateQueries({ queryKey: ['items', factoryKey] }),
    queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] }),
    queryClient.invalidateQueries({ queryKey: ['payments', factoryKey] }),
    queryClient.invalidateQueries({ queryKey: ['analytics', factoryKey] }),
  ])
}
