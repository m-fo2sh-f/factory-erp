import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../auth/hooks/useAuth'
import { fetchParties } from '../api/partiesApi'
import type { PartyListFilters } from '../types'

export function usePartiesQuery(filters: PartyListFilters) {
  const { factoryKey } = useAuth()

  return useQuery({
    queryKey: ['parties', factoryKey, filters],
    queryFn: ({ signal }) => fetchParties(filters, signal),
    placeholderData: (prev) => prev,
  })
}
