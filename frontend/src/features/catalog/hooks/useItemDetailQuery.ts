import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../auth/hooks/useAuth'
import { fetchItemDetail } from '../api/catalogApi'

export function useItemDetailQuery(itemId: number | null) {
  const { factoryKey } = useAuth()

  return useQuery({
    queryKey: ['items', factoryKey, 'detail', itemId],
    queryFn: ({ signal }) => fetchItemDetail(itemId as number, signal),
    enabled: Boolean(factoryKey) && itemId !== null,
  })
}
