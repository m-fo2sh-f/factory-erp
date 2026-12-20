import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../auth/hooks/useAuth'
import { fetchItems } from '../api/catalogApi'
import type { ItemListFilters } from '../types'

export function useItemsQuery(filters: ItemListFilters) {
  const { factoryKey } = useAuth()

  return useQuery({
    queryKey: ['items', factoryKey, filters],
    queryFn: ({ signal }) => fetchItems(filters, signal),
    placeholderData: (prev) => prev,
  })
}
