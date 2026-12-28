import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../shared/api/client'
import * as authApi from '../features/auth/api/authApi'
import { AuthProvider } from '../features/auth/context/AuthContext'
import { AppRouter } from './router'

vi.mock('../features/auth/api/authApi', async (importOriginal) => {
  const actual = await importOriginal<typeof authApi>()
  return {
    ...actual,
    fetchFactories: vi.fn().mockResolvedValue([
      { key: 'factory_1', name: 'مصنع الطنطاوي 1', subtitle: 'للملابس الداخلية' },
      { key: 'factory_2', name: 'مصنع الطنطاوي 2', subtitle: 'فرع التوسعات' },
    ]),
    fetchMeRequest: vi.fn(),
    logoutRequest: vi.fn(),
  }
})

function renderRouter(initialRoute = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <AuthProvider>
          <AppRouter />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('AppRouter and Auth hydration', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    vi.clearAllMocks()
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          from: '2026-12-01',
          to: '2026-12-26',
          net_sales: '0.00',
          net_purchases: '0.00',
          expenses: '0.00',
          cogs: '0.00',
          gross_profit: '0.00',
          net_profit: '0.00',
          receivables: '0.00',
          payables: '0.00',
          low_stock_items: [],
          pending_cheques: [],
          top_creditors: [],
          top_debtors: [],
        },
      },
    })
  })

  it('redirects unauthenticated visitors to Arabic login screen', async () => {
    renderRouter('/')

    expect(await screen.findByText('تسجيل الدخول للنظام')).toBeInTheDocument()
  })

  it('hydrates active factory session, shows clear factory badge, and switches factory cleanly', async () => {
    window.sessionStorage.setItem('tantawi_tab_factory', 'factory_1')
    window.localStorage.setItem('tantawi_token_factory_1', 'token-f1')

    vi.mocked(authApi.fetchMeRequest).mockResolvedValue({
      factory: 'factory_1',
      user: { id: 1, name: 'عبد الرحمن الطنطاوي', username: 'admin', is_active: true },
      settings: {
        id: 1,
        factory_name: 'مصنع الطنطاوي للملابس',
        subtitle: 'للملابس الداخلية',
        phones: null,
        address: 'المحلة الكبرى',
        invoice_footer_notes: null,
      },
    })

    renderRouter('/')

    expect(await screen.findByText('مصنع 1 — مصنع الطنطاوي للملابس')).toBeInTheDocument()
    // Dashboard stats MUST be hidden by default until user enters current account password
    expect(await screen.findByText('الإحصائيات محمية بكلمة المرور')).toBeInTheDocument()
    expect(screen.queryByText('صافي المبيعات (بعد المرتجعات)')).not.toBeInTheDocument()

    // Switch to Factory 2 (no token yet -> navigates to login keeping Factory 1 token intact!)
    const switchButtons = screen.getAllByRole('button', { name: 'التبديل للمصنع الثاني' })
    fireEvent.click(switchButtons[0]!)

    expect(await screen.findByText('تسجيل الدخول للنظام')).toBeInTheDocument()
    expect(window.localStorage.getItem('tantawi_token_factory_1')).toBe('token-f1')
  })

  it('logs out and clears active factory token', async () => {
    window.sessionStorage.setItem('tantawi_tab_factory', 'factory_1')
    window.localStorage.setItem('tantawi_token_factory_1', 'token-f1')

    vi.mocked(authApi.fetchMeRequest).mockResolvedValue({
      factory: 'factory_1',
      user: { id: 1, name: 'صاحب المصنع', username: 'admin', is_active: true },
      settings: {
        id: 1,
        factory_name: 'مصنع الطنطاوي 1',
        subtitle: null,
        phones: null,
        address: null,
        invoice_footer_notes: null,
      },
    })
    vi.mocked(authApi.logoutRequest).mockResolvedValue()

    renderRouter('/')
    await screen.findByText('مصنع 1 — مصنع الطنطاوي 1')

    fireEvent.click(screen.getByRole('button', { name: 'تسجيل الخروج' }))

    await waitFor(() => {
      expect(window.localStorage.getItem('tantawi_token_factory_1')).toBeNull()
      expect(screen.getByText('تسجيل الدخول للنظام')).toBeInTheDocument()
    })
  })
})
