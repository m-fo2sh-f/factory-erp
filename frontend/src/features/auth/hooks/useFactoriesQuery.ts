import { useQuery } from '@tanstack/react-query'
import type { FactoryOption } from '../../../shared/api/types'
import { fetchFactories } from '../api/authApi'

const FALLBACK_FACTORIES: FactoryOption[] = [
  { key: 'factory_1', name: 'مصنع الطنطاوي 1', subtitle: 'الحساب والمخزن المستقل الأول' },
  { key: 'factory_2', name: 'مصنع الطنطاوي 2', subtitle: 'الحساب والمخزن المستقل الثاني' },
]

export function useFactoriesQuery() {
  const query = useQuery({
    queryKey: ['factories-directory'],
    queryFn: ({ signal }) => fetchFactories(signal),
    staleTime: 60_000,
    retry: false,
  })

  return {
    factories: query.data?.length ? query.data : FALLBACK_FACTORIES,
    isConnectionError: query.isError,
    isLoading: query.isLoading,
  }
}
