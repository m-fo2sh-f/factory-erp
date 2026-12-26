import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { extractApiErrorMessage } from '../../../shared/api/client'
import { TextInputField } from '../../../shared/components/FormField'
import { normalizeDigitsToAscii } from '../../../shared/utils/validation'
import * as authApi from '../../auth/api/authApi'
import { AuthProvider } from '../../auth/context/AuthContext'
import * as catalogApi from '../../catalog/api/catalogApi'
import * as partiesApi from '../../parties/api/partiesApi'
import { PartySearchSelect } from '../../parties/components/PartySearchSelect'
import { SalesInvoiceFormModal } from '../../sales/components/SalesInvoiceFormModal'
import * as salesApi from '../../sales/api/salesApi'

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
vi.mock('../../sales/api/salesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof salesApi>()
  return { ...actual, createSalesInvoiceRequest: vi.fn() }
})

describe('Aseel UX & Security Regressions', () => {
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
      data: [
        { id: 10, name: 'تاجر أول', phone: '0101', address: null, type: 'trader', supplier_category: null, opening_balance: '0.00', current_balance: '0.00', notes: null, is_active: true },
        { id: 11, name: 'تاجر ثاني', phone: '0102', address: null, type: 'trader', supplier_category: null, opening_balance: '0.00', current_balance: '0.00', notes: null, is_active: true },
      ],
      summary: { total_traders_balance: '0.00', total_suppliers_balance: '0.00' },
      meta: { current_page: 1, last_page: 1, per_page: 20, total: 2 },
    })
    vi.mocked(catalogApi.fetchItems).mockResolvedValue({
      success: true,
      data: [
        {
          id: 5,
          code: 'FIN-5',
          name: 'عباية قطعة',
          type: 'finished',
          unit: 'piece',
          pieces_per_unit: 1,
          description: null,
          current_stock: '120.000',
          damaged_stock: '0.000',
          min_stock: '0.000',
          is_low_stock: false,
          default_cost_price: '0.00',
          weighted_avg_cost: '12.6667',
          default_sale_price: '100.00',
          is_active: true,
        },
      ],
      summary: { total_items: 1, low_stock_count: 0, fabric_count: 0, supply_count: 0, finished_count: 1 },
      meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 },
    })
  })

  it('normalizes Arabic-Indic digits and decimal separator inside numeric inputs', () => {
    expect(normalizeDigitsToAscii('١٢٫٥')).toBe('12.5')
    const onChange = vi.fn()
    render(<TextInputField id="num_test" label="كمية" inputMode="decimal" value="" onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('كمية'), { target: { value: '٧٫٥' } })
    expect(onChange).toHaveBeenCalledWith('7.5')
  })

  it('selects highlighted party with ArrowDown + Enter in PartySearchSelect', async () => {
    const onSelect = vi.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <PartySearchSelect id="p_sel" label="التاجر" partyType="trader" selectedId="" onSelect={onSelect} />
        </AuthProvider>
      </QueryClientProvider>,
    )

    const input = screen.getByLabelText('التاجر')
    fireEvent.focus(input)
    await screen.findByText('تاجر ثاني')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledWith('11', expect.objectContaining({ name: 'تاجر ثاني' }))
  })

  it('converts explicit 7.5 dozen input on piece-stored finished item to exact 90 pieces', async () => {
    vi.mocked(salesApi.createSalesInvoiceRequest).mockResolvedValue({
      id: 99,
      invoice_number: '000099',
      party_id: 10,
      trader_name: 'تاجر أول',
      trader_phone: null,
      invoice_date: '2026-12-26',
      packages_count: null,
      subtotal: '9000.00',
      discount: '0.00',
      total_amount: '9000.00',
      paid_amount: '0.00',
      remaining_amount: '9000.00',
      previous_balance_snapshot: '0.00',
      total_with_previous: '9000.00',
      total_cogs: '1140.00',
      status: 'posted',
      notes: null,
      items: [],
    })

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <SalesInvoiceFormModal copyFrom={null} onClose={vi.fn()} onSaved={vi.fn()} />
        </AuthProvider>
      </QueryClientProvider>,
    )

    const traderInput = screen.getByLabelText('التاجر')
    fireEvent.focus(traderInput)
    const option = await screen.findByRole('button', { name: /تاجر أول/ })
    fireEvent.mouseDown(option)

    await screen.findByRole('option', { name: /عباية قطعة/ })
    fireEvent.change(screen.getByLabelText('الموديل #1'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'بيع وتسعير بالدستة' }))
    fireEvent.change(screen.getByLabelText('الكمية (دستة — مثال 7.5)'), { target: { value: '7.5' } })

    expect(screen.getByText('7.5 دستة = 90 قطعة فعلية')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'حفظ فاتورة البيع' }))

    await waitFor(() => {
      expect(salesApi.createSalesInvoiceRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          items: [
            expect.objectContaining({
              item_id: 5,
              quantity: '90',
              total_pieces: 90,
              price_mode: 'dozen',
              unit_price: '1200.00',
            }),
          ],
        }),
        expect.any(String),
      )
    })
  })

  it('surfaces field-level Arabic error and POST network-drop uncertainty message', () => {
    const fieldErr = new AxiosError('Unprocessable', '422', undefined, undefined, {
      status: 422,
      statusText: 'Unprocessable',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: {
        success: false,
        message: 'بيانات غير صالحة',
        errors: { 'items.0.quantity': ['الكمية أكبر من المتبقي القابل للإرجاع'] },
      },
    })
    expect(extractApiErrorMessage(fieldErr)).toBe('الكمية أكبر من المتبقي القابل للإرجاع')

    const postDrop = new AxiosError('Network Error', 'ERR_NETWORK', {
      method: 'post',
      headers: new AxiosHeaders(),
    })
    expect(extractApiErrorMessage(postDrop)).toContain('انقطع الاتصال أثناء الحفظ')
  })
})
