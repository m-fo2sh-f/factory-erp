import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authApi from '../../auth/api/authApi'
import { AuthProvider } from '../../auth/context/AuthContext'
import * as catalogApi from '../../catalog/api/catalogApi'
import * as partiesApi from '../../parties/api/partiesApi'
import * as purchasesApi from '../../purchases/api/purchasesApi'
import * as salesApi from '../api/salesApi'
import { SalesSection } from '../components/SalesSection'

vi.mock('../../auth/api/authApi', async (importOriginal) => {
  const actual = await importOriginal<typeof authApi>()
  return { ...actual, fetchMeRequest: vi.fn() }
})
vi.mock('../../parties/api/partiesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof partiesApi>()
  return { ...actual, fetchParties: vi.fn() }
})
vi.mock('../../catalog/api/catalogApi', async (importOriginal) => {
  const actual = await importOriginal<typeof catalogApi>()
  return { ...actual, fetchItems: vi.fn() }
})
vi.mock('../../purchases/api/purchasesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof purchasesApi>()
  return { ...actual, fetchSupplierLastPrice: vi.fn() }
})
vi.mock('../api/salesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof salesApi>()
  return { ...actual, fetchSalesInvoices: vi.fn(), createSalesInvoiceRequest: vi.fn(), cancelSalesInvoiceRequest: vi.fn() }
})

function renderSales() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <SalesSection />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('SalesSection', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    window.sessionStorage.setItem('tantawi_tab_factory', 'factory_1')
    window.localStorage.setItem('tantawi_token_factory_1', 'tok')
    vi.clearAllMocks()

    vi.mocked(authApi.fetchMeRequest).mockResolvedValue({
      factory: 'factory_1',
      user: { id: 1, name: 'صاحب المصنع', username: 'admin', is_active: true },
      settings: { id: 1, factory_name: 'مصنع الطنطاوي 1', subtitle: null, phones: null, address: null, invoice_footer_notes: null },
    })
    vi.mocked(partiesApi.fetchParties).mockResolvedValue({
      success: true,
      data: [{ id: 1, name: 'الحاج شعبان ومحمود', phone: null, address: null, type: 'trader', supplier_category: null, opening_balance: '0.00', current_balance: '0.00', notes: null, is_active: true }],
      summary: { total_traders_balance: '0.00', total_suppliers_balance: '0.00' },
      meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 },
    })
    vi.mocked(catalogApi.fetchItems).mockResolvedValue({
      success: true,
      data: [{ id: 2, code: 'FIN-0001', name: 'بيجامة زرار', type: 'finished', unit: 'dozen', pieces_per_unit: 12, description: null, current_stock: '10.000', damaged_stock: '0.000', min_stock: '0.000', is_low_stock: false, default_cost_price: '1000.00', default_sale_price: '1710.00', is_active: true }],
      summary: { total_items: 1, low_stock_count: 0, fabric_count: 0, supply_count: 0, finished_count: 1 },
      meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 },
    })
    vi.mocked(purchasesApi.fetchSupplierLastPrice).mockResolvedValue({ unit_price: '1710.00', source: 'last_sales_invoice' })
    vi.mocked(salesApi.fetchSalesInvoices).mockResolvedValue({
      success: true,
      data: [],
      summary: { posted_count: 0, cancelled_count: 0, total_posted_amount: '0.00', total_cogs: '0.00' },
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 },
    })
  })

  it('creates a trader sales invoice with fractional dozen and auto-fetched price', async () => {
    vi.mocked(salesApi.createSalesInvoiceRequest).mockResolvedValue({
      id: 1,
      invoice_number: '000001',
      party_id: 1,
      trader_name: 'الحاج شعبان ومحمود',
      trader_phone: null,
      invoice_date: '2026-12-10',
      packages_count: 1,
      subtotal: '12825.00',
      discount: '0.00',
      total_amount: '12825.00',
      paid_amount: '5000.00',
      remaining_amount: '7825.00',
      previous_balance_snapshot: '0.00',
      total_with_previous: '7825.00',
      total_cogs: '7500.00',
      status: 'posted',
      notes: null,
      items: [],
    })

    renderSales()
    expect(await screen.findByText('لا توجد فواتير بيع مسجلة بعد')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'فاتورة بيع جديدة' }))
    const traderInput = screen.getByLabelText('التاجر')
    fireEvent.focus(traderInput)
    const traderOption = await screen.findByRole('button', { name: /الحاج شعبان ومحمود/ })
    fireEvent.mouseDown(traderOption)

    const itemInput = screen.getByLabelText('الموديل #1')
    fireEvent.focus(itemInput)
    const itemOption = await screen.findByRole('button', { name: /بيجامة زرار/ })
    fireEvent.mouseDown(itemOption)
    await waitFor(() => {
      expect(screen.getByLabelText('سعر الدستة')).toHaveValue('1710.00')
    })

    fireEvent.change(screen.getByLabelText('عدد الطرود (اختياري)'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('الكمية (دستة)'), { target: { value: '7.5' } })
    expect(screen.getAllByText('12,825.00').length).toBeGreaterThanOrEqual(1)

    fireEvent.change(screen.getByLabelText('المدفوع الآن (جنيه)'), { target: { value: '5000' } })
    expect(screen.getByText('7,825.00')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'حفظ فاتورة البيع' }))
    await waitFor(() => {
      expect(salesApi.createSalesInvoiceRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          party_id: 1,
          packages_count: 1,
          paid_amount: '5000',
          items: [{ item_id: 2, stock_bucket: 'normal', quantity: '7.5', price_mode: 'dozen', unit_price: '1710.00' }],
        }),
        expect.any(String),
      )
      expect(screen.getByText('تم حفظ فاتورة البيع رقم 000001 وخصم البضاعة من المخزن بنجاح')).toBeInTheDocument()
    })
  })
})
