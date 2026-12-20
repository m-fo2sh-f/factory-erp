export type FactoryKey = 'factory_1' | 'factory_2'

export interface FactoryOption {
  key: FactoryKey
  name: string
  subtitle: string | null
}

export interface ApiEnvelope<T> {
  success: boolean
  message?: string
  data: T
}

export interface ApiErrorEnvelope {
  success: false
  message: string
  errors?: Record<string, string[]>
}

export interface PaginationMeta {
  current_page: number
  last_page: number
  per_page: number
  total: number
}

export interface PaginatedEnvelope<T> {
  success: boolean
  data: T[]
  meta: PaginationMeta
}

export interface PaginatedWithSummaryEnvelope<T, S> extends PaginatedEnvelope<T> {
  summary: S
}
