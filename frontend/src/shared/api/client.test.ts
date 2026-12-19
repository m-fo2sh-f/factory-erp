import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  apiClient,
  configureHttpSessionDependencies,
  extractApiErrorMessage,
  registerUnauthorizedHandler,
} from './client'
import {
  clearFactoryToken,
  getActiveFactoryKey,
  getFactoryToken,
  setActiveFactoryKey,
  setFactoryToken,
} from '../utils/storage'

describe('apiClient and error extractor', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    configureHttpSessionDependencies({
      getFactoryKey: getActiveFactoryKey,
      getToken: getFactoryToken,
      clearToken: clearFactoryToken,
    })
  })

  it('injects X-Factory and factory-specific Bearer token into outgoing requests', async () => {
    setActiveFactoryKey('factory_2')
    setFactoryToken('factory_1', 'token-f1')
    setFactoryToken('factory_2', 'token-f2')

    const adapterSpy = vi.fn(async (config) => ({
      data: { success: true },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }))

    await apiClient.get('/auth/me', { adapter: adapterSpy })

    const sentConfig = adapterSpy.mock.calls[0]?.[0]
    expect(sentConfig.headers.get('X-Factory')).toBe('factory_2')
    expect(sentConfig.headers.get('Authorization')).toBe('Bearer token-f2')
  })

  it('clears ONLY the failing request factory token on 401 without wiping another active factory', async () => {
    setActiveFactoryKey('factory_2')
    setFactoryToken('factory_1', 'stale-f1-token')
    setFactoryToken('factory_2', 'valid-f2-token')

    const unauthorizedSpy = vi.fn()
    const unsubscribe = registerUnauthorizedHandler(unauthorizedSpy)

    const adapter401 = vi.fn(async (config) => {
      // Simulate request sent earlier for factory_1 while user switched to factory_2
      config.headers.set('X-Factory', 'factory_1')
      throw new AxiosError(
        'Unauthorized',
        'ERR_BAD_REQUEST',
        config,
        {},
        {
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config,
          data: { success: false, message: 'انتهت الجلسة' },
        },
      )
    })

    await expect(apiClient.get('/auth/me', { adapter: adapter401 })).rejects.toThrow()

    expect(getFactoryToken('factory_1')).toBeNull()
    expect(getFactoryToken('factory_2')).toBe('valid-f2-token')
    expect(unauthorizedSpy).not.toHaveBeenCalled()

    unsubscribe()
  })

  it('filters out non-Arabic server messages and formats offline errors in friendly Arabic', () => {
    const englishServerError = new AxiosError(
      'Server Error',
      'ERR_BAD_RESPONSE',
      undefined,
      {},
      {
        status: 500,
        statusText: 'Server Error',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { success: false, message: 'Server Error' },
      },
    )

    expect(extractApiErrorMessage(englishServerError)).toBe(
      'حدث عطل مؤقت في الكمبيوتر الرئيسي للمصنع، يرجى المحاولة مرة أخرى',
    )

    const arabicError = new AxiosError(
      'Validation',
      'ERR_BAD_REQUEST',
      undefined,
      {},
      {
        status: 422,
        statusText: 'Unprocessable',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { success: false, message: 'اسم المستخدم غير صحيح' },
      },
    )

    expect(extractApiErrorMessage(arabicError)).toBe('اسم المستخدم غير صحيح')

    const networkError = new AxiosError('Network Error', 'ERR_NETWORK')
    expect(extractApiErrorMessage(networkError)).toContain('الكمبيوتر الرئيسي للمصنع')
  })
})
