import { apiClient } from '../../../shared/api/client'
import type { ApiEnvelope, FactoryOption } from '../../../shared/api/types'
import type {
  LoginPayload,
  LoginResponseData,
  MeResponseData,
  UpdatePasswordPayload,
} from '../types'

export async function fetchFactories(signal?: AbortSignal): Promise<FactoryOption[]> {
  const response = await apiClient.get<ApiEnvelope<FactoryOption[]>>('/factories', { signal })
  return response.data.data
}

export async function loginRequest(payload: LoginPayload): Promise<LoginResponseData> {
  const response = await apiClient.post<ApiEnvelope<LoginResponseData>>('/auth/login', payload)
  return response.data.data
}

export async function fetchMeRequest(signal?: AbortSignal): Promise<MeResponseData> {
  const response = await apiClient.get<ApiEnvelope<MeResponseData>>('/auth/me', { signal })
  return response.data.data
}

export async function logoutRequest(): Promise<void> {
  await apiClient.post('/auth/logout')
}

export async function updatePasswordRequest(payload: UpdatePasswordPayload): Promise<void> {
  await apiClient.put('/settings/password', payload)
}
