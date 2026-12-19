import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearFactoryToken,
  getActiveFactoryKey,
  getFactoryToken,
  resolveInitialFactoryKey,
  setActiveFactoryKey,
  setFactoryToken,
} from './storage'

describe('factory storage isolation', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    window.history.replaceState({}, '', '/')
  })

  it('stores separate tokens per factory without collision', () => {
    setFactoryToken('factory_1', 'token-one')
    setFactoryToken('factory_2', 'token-two')

    expect(getFactoryToken('factory_1')).toBe('token-one')
    expect(getFactoryToken('factory_2')).toBe('token-two')

    clearFactoryToken('factory_1')
    expect(getFactoryToken('factory_1')).toBeNull()
    expect(getFactoryToken('factory_2')).toBe('token-two')
  })

  it('isolates active factory per tab in sessionStorage when another tab opens factory 2', () => {
    // Tab 1 selects factory_1
    setActiveFactoryKey('factory_1')
    expect(getActiveFactoryKey()).toBe('factory_1')

    // Simulate Tab 2 updating localStorage hint by opening ?factory=factory_2
    window.localStorage.setItem('tantawi_last_factory_hint', 'factory_2')

    // Tab 1 remains strictly on factory_1 because sessionStorage owns this tab
    expect(getActiveFactoryKey()).toBe('factory_1')
  })

  it('resolves factory from valid ?factory= query param and ignores invalid values', () => {
    window.history.replaceState({}, '', '/?factory=factory_2')
    expect(resolveInitialFactoryKey()).toBe('factory_2')

    window.sessionStorage.clear()
    window.localStorage.setItem('tantawi_last_factory_hint', 'invalid_factory')
    window.history.replaceState({}, '', '/?factory=unknown')

    expect(resolveInitialFactoryKey()).toBe('factory_1')
  })
})
