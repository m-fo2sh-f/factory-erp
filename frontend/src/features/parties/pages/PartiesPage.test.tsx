import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authApi from '../../auth/api/authApi'
import { AuthProvider } from '../../auth/context/AuthContext'
import * as partiesApi from '../api/partiesApi'
import type { PartyItem } from '../types'
import { PartiesPage } from './PartiesPage'

vi.mock('../../auth/api/authApi', async (importOriginal) => {
  const actual = await importOriginal<typeof authApi>()
  return { ...actual, fetchMeRequest: vi.fn() }
})

vi.mock('../api/partiesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof partiesApi>()
  return {
    ...actual,
    fetchParties: vi.fn(),
    createPartyRequest: vi.fn(),
    updatePartyRequest: vi.fn(),
  }
})

function renderParties() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <PartiesPage />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

const sampleTrader: PartyItem = {
  id: 1,
  name: 'الحاج السيد عبد النعيم',
  phone: '01001112223',
  address: 'المحلة الكبرى',
  type: 'trader',
  supplier_category: null,
  opening_balance: '122200.50',
  current_balance: '122200.50',
  notes: null,
  is_active: true,
}

const zeroTrader: PartyItem = {
  id: 3,
  name: 'تاجر خالص',
  phone: null,
  address: null,
  type: 'trader',
  supplier_category: null,
  opening_balance: '0.00',
  current_balance: '0.00',
  notes: null,
  is_active: true,
}

const reverseTrader: PartyItem = {
  id: 4,
  name: 'تاجر دائن',
  phone: null,
  address: null,
  type: 'trader',
  supplier_category: null,
  opening_balance: '-3000.00',
  current_balance: '-3000.00',
  notes: null,
  is_active: true,
}

describe('PartiesPage', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    window.sessionStorage.setItem('tantawi_tab_factory', 'factory_1')
    window.localStorage.setItem('tantawi_token_factory_1', 'tok')
    vi.clearAllMocks()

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

    vi.mocked(partiesApi.fetchParties).mockResolvedValue({
      success: true,
      data: [sampleTrader],
      summary: {
        total_traders_balance: '122200.50',
        total_suppliers_balance: '91430.00',
      },
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
    })
  })

  it('renders trader summary and creates a new trader with direction toggle and validation', async () => {
    vi.mocked(partiesApi.createPartyRequest).mockResolvedValue({
      ...sampleTrader,
      id: 2,
      name: 'تاجر جديد',
      opening_balance: '-5000.00',
      current_balance: '-5000.00',
    })

    renderParties()

    expect((await screen.findAllByText('الحاج السيد عبد النعيم')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('122,200.50').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('91,430.00')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'إضافة تاجر' }))
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الحساب' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('يرجى إدخال اسم التاجر أو المورد')

    fireEvent.change(screen.getByLabelText('اسم التاجر'), { target: { value: 'تاجر جديد' } })
    fireEvent.change(screen.getByLabelText('رصيد أول المدة (جنيه)'), { target: { value: '5000.00' } })
    fireEvent.change(screen.getByLabelText('اتجاه الرصيد'), { target: { value: 'reverse' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الحساب' }))

    await waitFor(() => {
      expect(partiesApi.createPartyRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'تاجر جديد',
          type: 'trader',
          opening_balance: '-5000.00',
        }),
        expect.any(String),
      )
      expect(screen.getByText('تم إضافة الحساب الجديد بنجاح')).toBeInTheDocument()
    })
  })

  it('edits an existing party and shows backend 422 Arabic error message', async () => {
    vi.mocked(partiesApi.updatePartyRequest).mockRejectedValue(
      new AxiosError(
        'Unprocessable',
        '422',
        undefined,
        undefined,
        {
          status: 422,
          statusText: 'Unprocessable Entity',
          headers: {},
          config: { headers: new AxiosHeaders() },
          data: {
            success: false,
            message: 'لا يمكن تعديل رصيد أول المدة بعد وجود حركات مسجلة لهذا الحساب',
          },
        },
      ),
    )

    renderParties()
    expect((await screen.findAllByText('الحاج السيد عبد النعيم')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل' })[0])
    expect(screen.getByText('تعديل حساب: الحاج السيد عبد النعيم')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('رصيد أول المدة (جنيه)'), { target: { value: '100.00' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الحساب' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'لا يمكن تعديل رصيد أول المدة بعد وجود حركات مسجلة لهذا الحساب',
    )
    expect(partiesApi.updatePartyRequest).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ opening_balance: '100.00' }),
      expect.any(String),
    )
  })

  it('switches to suppliers tab and filters by supplier category', async () => {
    renderParties()
    expect((await screen.findAllByText('الحاج السيد عبد النعيم')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole('tab', { name: 'الموردون' }))
    await waitFor(() => {
      expect(partiesApi.fetchParties).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'supplier', page: 1 }),
        expect.anything(),
      )
    })

    fireEvent.click(screen.getByRole('tab', { name: 'موردو القماش' }))
    await waitFor(() => {
      expect(partiesApi.fetchParties).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'supplier', supplier_category: 'fabric', page: 1 }),
        expect.anything(),
      )
    })
  })

  it('displays zero balance as حساب خالص and reverse trader balance without minus sign', async () => {
    vi.mocked(partiesApi.fetchParties).mockResolvedValue({
      success: true,
      data: [zeroTrader, reverseTrader],
      summary: {
        total_traders_balance: '-3000.00',
        total_suppliers_balance: '0.00',
      },
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 2 },
    })

    renderParties()
    expect((await screen.findAllByText('حساب خالص')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('رصيد دائن للتاجر').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('3,000.00').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('-3,000.00')).not.toBeInTheDocument()
  })

  it('shows contextual search empty state and clears search', async () => {
    vi.mocked(partiesApi.fetchParties).mockImplementation(async (filters) => ({
      success: true,
      data: filters.search ? [] : [sampleTrader],
      summary: {
        total_traders_balance: '122200.50',
        total_suppliers_balance: '0.00',
      },
      meta: { current_page: 1, last_page: 1, per_page: 25, total: filters.search ? 0 : 1 },
    }))

    renderParties()
    expect((await screen.findAllByText('الحاج السيد عبد النعيم')).length).toBeGreaterThanOrEqual(1)

    fireEvent.change(screen.getByLabelText('بحث في الحسابات'), { target: { value: 'غير موجود' } })
    expect(await screen.findByText('لا توجد نتائج مطابقة للبحث')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'مسح البحث' }))
    expect((await screen.findAllByText('الحاج السيد عبد النعيم')).length).toBeGreaterThanOrEqual(1)
  })

  it('renders error banner when loading parties fails and supports pagination', async () => {
    vi.mocked(partiesApi.fetchParties).mockRejectedValueOnce(new Error('network down'))

    renderParties()
    expect(
      await screen.findByText('تعذر تحميل قائمة الحسابات من الكمبيوتر الرئيسي للمصنع'),
    ).toBeInTheDocument()
  })

  it('navigates across pages via PaginationControls', async () => {
    vi.mocked(partiesApi.fetchParties).mockImplementation(async (filters) => ({
      success: true,
      data: [sampleTrader],
      summary: {
        total_traders_balance: '122200.50',
        total_suppliers_balance: '0.00',
      },
      meta: { current_page: filters.page ?? 1, last_page: 2, per_page: 25, total: 30 },
    }))

    renderParties()
    expect(await screen.findByRole('button', { name: 'التالي' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'التالي' }))

    await waitFor(() => {
      expect(partiesApi.fetchParties).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2 }),
        expect.anything(),
      )
    })
  })
})
