import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authApi from '../api/authApi'
import { AuthProvider } from '../context/AuthContext'
import { LoginPage } from './LoginPage'

vi.mock('../api/authApi', async (importOriginal) => {
  const actual = await importOriginal<typeof authApi>()
  return {
    ...actual,
    fetchFactories: vi.fn(),
    loginRequest: vi.fn(),
  }
})

function renderLogin() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('LoginPage', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    vi.clearAllMocks()
    vi.mocked(authApi.fetchFactories).mockResolvedValue([
      { key: 'factory_1', name: 'مصنع الطنطاوي 1', subtitle: 'للملابس الداخلية' },
      { key: 'factory_2', name: 'مصنع الطنطاوي 2', subtitle: 'فرع التوسعات' },
    ])
  })

  it('validates empty fields in Arabic and toggles password visibility', async () => {
    renderLogin()

    await waitFor(() => {
      expect(screen.getByText('مصنع الطنطاوي 1')).toBeInTheDocument()
      expect(screen.getByText('مصنع الطنطاوي 2')).toBeInTheDocument()
    })

    const submitButton = screen.getByRole('button', { name: 'دخول للنظام' })
    fireEvent.click(submitButton)
    expect(await screen.findByRole('alert')).toHaveTextContent('يرجى إدخال اسم المستخدم')

    fireEvent.change(screen.getByLabelText('اسم المستخدم'), { target: { value: 'admin' } })
    fireEvent.click(submitButton)
    expect(await screen.findByRole('alert')).toHaveTextContent('يرجى إدخال كلمة المرور')

    const passwordInput = screen.getByLabelText('كلمة المرور')
    expect(passwordInput).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: 'إظهار كلمة المرور' }))
    expect(passwordInput).toHaveAttribute('type', 'text')
  })

  it('submits credentials for selected factory and stores token', async () => {
    vi.mocked(authApi.loginRequest).mockResolvedValue({
      token: 'secret-token-2',
      factory: 'factory_2',
      user: { id: 1, name: 'صاحب المصنع', username: 'admin', is_active: true },
      settings: {
        id: 1,
        factory_name: 'مصنع الطنطاوي 2',
        subtitle: 'للملابس الداخلية',
        phones: null,
        address: 'المحلة الكبرى',
        invoice_footer_notes: null,
      },
    })

    renderLogin()

    const factory2Button = await screen.findByRole('button', { name: /مصنع الطنطاوي 2/i })
    fireEvent.click(factory2Button)
    expect(factory2Button).toHaveAttribute('aria-pressed', 'true')

    fireEvent.change(screen.getByLabelText('اسم المستخدم'), { target: { value: 'admin' } })
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'دخول للنظام' }))

    await waitFor(() => {
      expect(authApi.loginRequest).toHaveBeenCalledWith(
        expect.objectContaining({ username: 'admin', password: '123456' }),
      )
      expect(window.localStorage.getItem('tantawi_token_factory_2')).toBe('secret-token-2')
    })
  })

  it('shows friendly Arabic banner when main computer cannot be reached', async () => {
    vi.mocked(authApi.fetchFactories).mockRejectedValue(new Error('Network down'))

    renderLogin()

    expect(
      await screen.findByText(/لا يمكن الوصول حالياً إلى الكمبيوتر الرئيسي للمصنع/),
    ).toBeInTheDocument()
  })
})
