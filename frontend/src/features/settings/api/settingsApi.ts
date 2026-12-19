import { apiClient } from '../../../shared/api/client'
import type { ApiEnvelope } from '../../../shared/api/types'
import type { FactorySettings, UpdateFactorySettingsPayload } from '../types'

export async function updateFactorySettingsRequest(
  payload: UpdateFactorySettingsPayload,
): Promise<FactorySettings> {
  const response = await apiClient.put<ApiEnvelope<FactorySettings>>('/settings', payload)
  return response.data.data
}
