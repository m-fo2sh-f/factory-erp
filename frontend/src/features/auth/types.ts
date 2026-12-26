import type { FactoryKey } from '../../shared/api/types'
import type { FactorySettings } from '../settings/types'

export interface UserInfo {
  id: number
  name: string
  username: string
  role?: string
  is_active: boolean
}

export interface LoginPayload {
  username: string
  password: string
  device_name?: string
}

export interface UpdatePasswordPayload {
  current_password: string
  password: string
  password_confirmation: string
}

export interface LoginResponseData {
  token: string
  factory: FactoryKey
  user: UserInfo
  settings: FactorySettings
}

export interface MeResponseData {
  factory: FactoryKey
  user: UserInfo
  settings: FactorySettings
}
