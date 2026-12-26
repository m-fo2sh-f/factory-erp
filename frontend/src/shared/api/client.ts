import axios, { type AxiosError } from 'axios'
import {
  clearFactoryToken,
  getActiveFactoryKey,
  getFactoryToken,
  isValidFactoryKey,
} from '../utils/storage'
import type { ApiErrorEnvelope, FactoryKey } from './types'

const baseURL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'
const ARABIC_CHAR_REGEX = /[\u0600-\u06FF]/

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}

export interface HttpSessionDependencies {
  getFactoryKey: () => FactoryKey
  getToken: (key: FactoryKey) => string | null
  clearToken: (key: FactoryKey) => void
}

let sessionDependencies: HttpSessionDependencies = {
  getFactoryKey: getActiveFactoryKey,
  getToken: getFactoryToken,
  clearToken: clearFactoryToken,
}

let unauthorizedHandler: ((failedFactory: FactoryKey) => void) | null = null

export function configureHttpSessionDependencies(deps: HttpSessionDependencies): void {
  sessionDependencies = deps
}

export function registerUnauthorizedHandler(
  handler: (failedFactory: FactoryKey) => void,
): () => void {
  unauthorizedHandler = handler
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null
    }
  }
}

export const apiClient = axios.create({
  baseURL,
  timeout: 15000,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use((config) => {
  const factoryKey = sessionDependencies.getFactoryKey()
  const token = sessionDependencies.getToken(factoryKey)

  config.headers.set('X-Factory', factoryKey)

  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`)
  } else {
    config.headers.delete('Authorization')
  }

  // Ensure every mutating financial/production POST carries an Idempotency-Key.
  // Forms pass an explicit stable key per submit intent (retained across network drops).
  const method = (config.method ?? '').toLowerCase()
  const url = config.url ?? ''
  if (method === 'post' && !url.startsWith('/auth/') && !config.headers.get('Idempotency-Key')) {
    config.headers.set('Idempotency-Key', createIdempotencyKey())
  }

  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorEnvelope>) => {
    if (error.response?.status === 401) {
      const headerFactory =
        typeof error.config?.headers?.get === 'function'
          ? (error.config.headers.get('X-Factory') as string | undefined)
          : (error.config?.headers?.['X-Factory'] as string | undefined)

      const failedFactory: FactoryKey = isValidFactoryKey(headerFactory)
        ? headerFactory
        : sessionDependencies.getFactoryKey()

      sessionDependencies.clearToken(failedFactory)

      if (failedFactory === sessionDependencies.getFactoryKey()) {
        unauthorizedHandler?.(failedFactory)
      }
    }

    return Promise.reject(error)
  },
)

export function extractApiFieldErrors(error: unknown): Record<string, string> {
  if (!axios.isAxiosError<ApiErrorEnvelope>(error)) return {}
  const raw = error.response?.data?.errors
  if (!raw || typeof raw !== 'object') return {}
  const map: Record<string, string> = {}
  for (const [key, messages] of Object.entries(raw)) {
    if (Array.isArray(messages) && typeof messages[0] === 'string' && messages[0].trim() !== '') {
      map[key] = messages[0]
    }
  }
  return map
}

export function extractApiErrorMessage(
  error: unknown,
  fallback = 'حدث عطل مؤقت في الكمبيوتر الرئيسي للمصنع، يرجى المحاولة مرة أخرى',
): string {
  if (axios.isAxiosError<ApiErrorEnvelope>(error)) {
    const fieldErrors = extractApiFieldErrors(error)
    const firstFieldMsg = Object.values(fieldErrors)[0]
    const serverMessage = error.response?.data?.message
    if (firstFieldMsg && ARABIC_CHAR_REGEX.test(firstFieldMsg)) {
      return firstFieldMsg
    }
    if (typeof serverMessage === 'string' && ARABIC_CHAR_REGEX.test(serverMessage)) {
      return serverMessage
    }

    if (!error.response) {
      const method = (error.config?.method ?? '').toLowerCase()
      if (method === 'post' || method === 'put' || method === 'delete') {
        return 'انقطع الاتصال أثناء الحفظ — يرجى مراجعة القائمة للتأكد هل تم حفظ الحركة أم لا قبل إعادة المحاولة'
      }
      return 'تعذر الاتصال بالكمبيوتر الرئيسي للمصنع، تأكد من تشغيل البرنامج عليه واتصال الموبايل بنفس شبكة الواي فاي'
    }
  }

  return fallback
}
