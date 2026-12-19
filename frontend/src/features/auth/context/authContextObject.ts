import { createContext } from 'react'
import type { FactoryKey } from '../../../shared/api/types'
import type { FactorySettings } from '../../settings/types'
import type { LoginPayload, UserInfo } from '../types'

export interface AuthContextValue {
  factoryKey: FactoryKey
  user: UserInfo | null
  settings: FactorySettings | null
  isAuthenticated: boolean
  isInitializing: boolean
  selectFactory: (key: FactoryKey) => void
  login: (payload: LoginPayload) => Promise<void>
  logout: () => Promise<void>
  updateSettingsState: (settings: FactorySettings) => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
