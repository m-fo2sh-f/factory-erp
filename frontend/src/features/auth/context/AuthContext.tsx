import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { registerUnauthorizedHandler } from '../../../shared/api/client'
import type { FactoryKey } from '../../../shared/api/types'
import {
  clearFactoryToken,
  getFactoryToken,
  resolveInitialFactoryKey,
  setActiveFactoryKey,
  setFactoryToken,
} from '../../../shared/utils/storage'
import type { FactorySettings } from '../../settings/types'
import { fetchMeRequest, loginRequest, logoutRequest } from '../api/authApi'
import type { LoginPayload, MeResponseData } from '../types'
import { AuthContext, type AuthContextValue } from './authContextObject'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [factoryKey, setFactoryKey] = useState<FactoryKey>(() => resolveInitialFactoryKey())
  const [tokenRevision, setTokenRevision] = useState(0)

  const currentToken = useMemo(() => {
    void tokenRevision
    return getFactoryToken(factoryKey)
  }, [factoryKey, tokenRevision])

  const meQuery = useQuery({
    queryKey: ['auth', 'me', factoryKey],
    queryFn: ({ signal }) => fetchMeRequest(signal),
    enabled: Boolean(currentToken),
    retry: false,
    staleTime: 60_000,
  })

  useEffect(() => {
    return registerUnauthorizedHandler((failedFactory) => {
      queryClient.removeQueries({
        predicate: (query) => query.queryKey.includes(failedFactory),
      })
      setTokenRevision((prev) => prev + 1)
    })
  }, [queryClient])

  const sessionData = currentToken ? meQuery.data : undefined
  const user = sessionData?.user ?? null
  const settings = sessionData?.settings ?? null
  const isInitializing = Boolean(currentToken) && meQuery.isPending

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const prefix = factoryKey === 'factory_1' ? 'مصنع 1' : 'مصنع 2'
      const title = settings?.factory_name ? `${prefix}: ${settings.factory_name}` : `${prefix} — نظام الإدارة`
      document.title = `${title} | نظام إدارة المصنع`
    }
  }, [factoryKey, settings?.factory_name])

  const selectFactory = useCallback((key: FactoryKey) => {
    setActiveFactoryKey(key)
    setFactoryKey(key)
  }, [])

  const login = useCallback(
    async (payload: LoginPayload) => {
      const result = await loginRequest(payload)
      setActiveFactoryKey(result.factory)
      setFactoryToken(result.factory, result.token)
      queryClient.setQueryData<MeResponseData>(['auth', 'me', result.factory], {
        factory: result.factory,
        user: result.user,
        settings: result.settings,
      })
      setFactoryKey(result.factory)
      setTokenRevision((prev) => prev + 1)
    },
    [queryClient],
  )

  const logout = useCallback(async () => {
    try {
      await logoutRequest()
    } catch {
      // Clear local session even if token was already invalidated.
    } finally {
      clearFactoryToken(factoryKey)
      queryClient.removeQueries({
        predicate: (query) => query.queryKey.includes(factoryKey),
      })
      setTokenRevision((prev) => prev + 1)
    }
  }, [factoryKey, queryClient])

  const updateSettingsState = useCallback(
    (nextSettings: FactorySettings) => {
      queryClient.setQueryData<MeResponseData>(['auth', 'me', factoryKey], (prev) => {
        if (!prev) {
          return prev
        }

        return {
          ...prev,
          settings: nextSettings,
        }
      })
    },
    [factoryKey, queryClient],
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      factoryKey,
      user,
      settings,
      isAuthenticated: user !== null,
      isInitializing,
      selectFactory,
      login,
      logout,
      updateSettingsState,
    }),
    [factoryKey, user, settings, isInitializing, selectFactory, login, logout, updateSettingsState],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
