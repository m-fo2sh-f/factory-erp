import type { FactoryKey } from '../api/types'

const TAB_FACTORY_STORAGE_KEY = 'tantawi_tab_factory'
const LAST_FACTORY_HINT_KEY = 'tantawi_last_factory_hint'
const TOKEN_STORAGE_PREFIX = 'tantawi_token_'

export function isValidFactoryKey(value: string | null | undefined): value is FactoryKey {
  return value === 'factory_1' || value === 'factory_2'
}

export function resolveInitialFactoryKey(): FactoryKey {
  if (typeof window === 'undefined') {
    return 'factory_1'
  }

  const queryFactory = new URLSearchParams(window.location.search).get('factory')
  if (isValidFactoryKey(queryFactory)) {
    window.sessionStorage.setItem(TAB_FACTORY_STORAGE_KEY, queryFactory)
    window.localStorage.setItem(LAST_FACTORY_HINT_KEY, queryFactory)
    return queryFactory
  }

  const tabStored = window.sessionStorage.getItem(TAB_FACTORY_STORAGE_KEY)
  if (isValidFactoryKey(tabStored)) {
    return tabStored
  }

  const lastHint = window.localStorage.getItem(LAST_FACTORY_HINT_KEY)
  const resolved: FactoryKey = isValidFactoryKey(lastHint) ? lastHint : 'factory_1'
  window.sessionStorage.setItem(TAB_FACTORY_STORAGE_KEY, resolved)
  return resolved
}

export function getActiveFactoryKey(): FactoryKey {
  if (typeof window === 'undefined') {
    return 'factory_1'
  }

  const tabStored = window.sessionStorage.getItem(TAB_FACTORY_STORAGE_KEY)
  if (isValidFactoryKey(tabStored)) {
    return tabStored
  }

  return resolveInitialFactoryKey()
}

export function setActiveFactoryKey(key: FactoryKey): void {
  if (typeof window !== 'undefined') {
    window.sessionStorage.setItem(TAB_FACTORY_STORAGE_KEY, key)
    window.localStorage.setItem(LAST_FACTORY_HINT_KEY, key)
  }
}

export function getFactoryToken(key: FactoryKey): string | null {
  if (typeof window === 'undefined') {
    return null
  }

  return window.localStorage.getItem(`${TOKEN_STORAGE_PREFIX}${key}`)
}

export function setFactoryToken(key: FactoryKey, token: string): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(`${TOKEN_STORAGE_PREFIX}${key}`, token)
  }
}

export function clearFactoryToken(key: FactoryKey): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(`${TOKEN_STORAGE_PREFIX}${key}`)
  }
}
