import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authApi from '../../auth/api/authApi'
import { AuthProvider } from '../../auth/context/AuthContext'
import * as settingsApi from '../api/settingsApi'
import { SettingsPage } from './SettingsPage'

vi.mock('../../auth/api/authApi', async (importOriginal) => {
  const actual = await importOriginal<typeof authApi>()
  return {
    ...actual,
    fetchMeRequest: vi.fn(),
    updatePasswordRequest: vi.fn(),
  }
})

vi.mock('../api/settingsApi', async (importOriginal) => {
  const actual = await importOriginal<typeof settingsApi>()
  return {
    ...actual,
    updateFactorySettingsRequest: vi.fn(),
  }
})

function renderSettingsPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <SettingsPage />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('SettingsPage', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    window.sessionStorage.setItem('tantawi_tab_factory', 'factory_1')
    window.localStorage.setItem('tantawi_token_factory_1', 'valid-token')
    vi.clearAllMocks()

    vi.mocked(authApi.fetchMeRequest).mockResolvedValue({
      factory: 'factory_1',
      user: { id: 1, name: 'صاحب المصنع', username: 'admin', is_active: true },
      settings: {
        id: 1,
        factory_name: 'مصنع الطنطاوي 1',
        subtitle: 'للملابس الداخلية',
        management_line: 'تحت إدارة الحاج كمال الطنطاوي',
        phones: '01030057511',
        address: 'المحلة الكبرى',
        invoice_footer_notes: null,
      },
    })
  })

  it('updates factory info and reflects changes in live invoice header preview', async () => {
    vi.mocked(settingsApi.updateFactorySettingsRequest).mockResolvedValue({
      id: 1,
      factory_name: 'مصنع الطنطاوي الرئيسي',
      subtitle: 'ملابس داخلية',
      management_line: 'تحت إدارة الحاج كمال الطنطاوي',
      phones: '01030057511',
      address: 'المحلة الكبرى - المنطقة الصناعية',
      invoice_footer_notes: 'شكراً لتعاملكم معنا',
    })

    renderSettingsPage()

    const nameInput = await screen.findByDisplayValue('مصنع الطنطاوي 1')
    fireEvent.change(nameInput, { target: { value: 'مصنع الطنطاوي الرئيسي' } })
    fireEvent.change(screen.getByLabelText('سطر الإدارة (يظهر في الطباعة والكشوفات — اختياري)'), {
      target: { value: 'تحت إدارة الحاج كمال الطنطاوي' },
    })
    fireEvent.change(screen.getByLabelText('ملاحظات أسفل الفاتورة (اختياري)'), {
      target: { value: 'شكراً لتعاملكم معنا' },
    })

    // Live preview updates immediately before saving
    expect(screen.getByText('مصنع الطنطاوي الرئيسي')).toBeInTheDocument()
    expect(screen.getByText('تحت إدارة الحاج كمال الطنطاوي')).toBeInTheDocument()
    expect(screen.getByText('رقم الفاتورة:')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات المصنع' }))

    expect(
      await screen.findByText('تم حفظ بيانات المصنع وتحديث رأس الفواتير بنجاح'),
    ).toBeInTheDocument()
  })

  it('validates and updates password cleanly', async () => {
    vi.mocked(authApi.updatePasswordRequest).mockResolvedValue()

    renderSettingsPage()
    await screen.findByDisplayValue('مصنع الطنطاوي 1')

    fireEvent.change(screen.getByLabelText('كلمة المرور الحالية'), { target: { value: '123456' } })
    fireEvent.change(screen.getByLabelText('كلمة المرور الجديدة'), { target: { value: '123' } })
    fireEvent.change(screen.getByLabelText('تأكيد كلمة المرور الجديدة'), {
      target: { value: '123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'تحديث كلمة المرور' }))

    expect(
      await screen.findByText('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل'),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('كلمة المرور الجديدة'), {
      target: { value: 'newpass123' },
    })
    fireEvent.change(screen.getByLabelText('تأكيد كلمة المرور الجديدة'), {
      target: { value: 'newpass123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'تحديث كلمة المرور' }))

    expect(await screen.findByText('تم تغيير كلمة المرور بنجاح')).toBeInTheDocument()
  })
})
