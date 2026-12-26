import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authApi from '../../auth/api/authApi'
import { AuthProvider } from '../../auth/context/AuthContext'
import * as catalogApi from '../../catalog/api/catalogApi'
import * as partiesApi from '../../parties/api/partiesApi'
import * as purchasesApi from '../api/purchasesApi'
import { PurchasesSection } from '../components/PurchasesSection'
import type { PurchaseInvoice } from '../types'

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

vi.mock('../api/purchasesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof purchasesApi>()
  return {
    ...actual,
    fetchPurchaseInvoices: vi.fn(),
    createPurchaseInvoiceRequest: vi.fn(),
    cancelPurchaseInvoiceRequest: vi.fn(),
    fetchSupplierLastPrice: vi.fn(),
  }
})

function renderPurchases() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <PurchasesSection />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

const sampleInvoice: PurchaseInvoice = {
  id: 1,
  invoice_number: 'PINV-000001',
  supplier_invoice_ref: '0000092',
  party_id: 1,
  supplier_name: 'شركة إيمان وشيرين',
  supplier_phone: '01063993774',
  invoice_date: '2026-12-20',
  subtotal: '49450.00',
  discount: '0.00',
  total_amount: '49450.00',
  paid_amount: '10000.00',
  remaining_amount: '39450.00',
  previous_balance_snapshot: '91430.00',
  total_with_previous: '130880.00',
  status: 'posted',
  notes: null,
  items: [
    {
      id: 10,
      item_id: 5,
      item_name: 'فاسيه مكس',
      item_unit: 'kg',
      item_type: 'fabric',
      rolls_count: 24,
      gross_quantity: '418.600',
      tare_weight: '13.200',
      quantity: '405.400',
      unit_price: '122.00',
      subtotal: '49450.00',
    },
  ],
  created_at: '2026-12-20T12:00:00Z',
}

describe('PurchasesSection', () => {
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
      data: [
        {
          id: 1,
          name: 'شركة إيمان وشيرين',
          phone: null,
          address: null,
          type: 'supplier',
          supplier_category: 'fabric',
          opening_balance: '91430.00',
          current_balance: '91430.00',
          notes: null,
          is_active: true,
        },
      ],
      summary: { total_traders_balance: '0.00', total_suppliers_balance: '91430.00' },
      meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 },
    })

    vi.mocked(catalogApi.fetchItems).mockImplementation(async (filters) => {
      if (filters.type === 'supply') {
        return {
          success: true,
          data: [
            {
              id: 7,
              code: 'SUP-0001',
              name: 'كيس وسط',
              type: 'supply',
              unit: 'piece',
              pieces_per_unit: 1,
              description: null,
              current_stock: '100.000',
              damaged_stock: '0.000',
              min_stock: '0.000',
              is_low_stock: false,
              default_cost_price: '0.50',
              default_sale_price: null,
              is_active: true,
            },
          ],
          summary: {
            total_items: 2,
            low_stock_count: 0,
            fabric_count: 1,
            supply_count: 1,
            finished_count: 0,
          },
          meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 },
        }
      }

      return {
        success: true,
        data: [
          {
            id: 5,
            code: 'FAB-0001',
            name: 'فاسيه مكس',
            type: 'fabric',
            unit: 'kg',
            pieces_per_unit: 1,
            description: null,
            current_stock: '0.000',
            damaged_stock: '0.000',
            min_stock: '0.000',
            is_low_stock: false,
            default_cost_price: '122.00',
            default_sale_price: null,
            is_active: true,
          },
        ],
        summary: {
          total_items: 2,
          low_stock_count: 0,
          fabric_count: 1,
          supply_count: 1,
          finished_count: 0,
        },
        meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 },
      }
    })

    vi.mocked(purchasesApi.fetchPurchaseInvoices).mockResolvedValue({
      success: true,
      data: [sampleInvoice],
      summary: {
        posted_count: 1,
        cancelled_count: 0,
        total_posted_amount: '49450.00',
      },
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
    })

    vi.mocked(purchasesApi.fetchSupplierLastPrice).mockResolvedValue({
      unit_price: '122.00',
      source: 'last_purchase_invoice',
    })
  })

  it('creates a supplier invoice with net weight, discount preview, rounded subtotal, and hides tare for supplies', async () => {
    vi.mocked(purchasesApi.createPurchaseInvoiceRequest).mockResolvedValue(sampleInvoice)

    renderPurchases()
    expect((await screen.findAllByText('شركة إيمان وشيرين')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole('button', { name: 'فاتورة شراء جديدة' }))
    await screen.findByRole('option', { name: /كيس وسط/ })

    // Selecting supply hides tare_weight completely
    fireEvent.change(screen.getByLabelText('صنف السطر 1'), { target: { value: '7' } })
    expect(screen.queryByLabelText('وزن الغلاف 1')).not.toBeInTheDocument()

    // Select fabric first, then supplier via debounced search combobox -> fetches last price
    fireEvent.change(screen.getByLabelText('صنف السطر 1'), { target: { value: '5' } })
    const supplierInput = screen.getByLabelText('المورد')
    fireEvent.focus(supplierInput)
    const supplierOption = await screen.findByRole('button', { name: /شركة إيمان وشيرين/ })
    fireEvent.mouseDown(supplierOption)

    await waitFor(() => {
      expect(screen.getByLabelText('سعر السطر 1')).toHaveValue('122.00')
    })

    fireEvent.change(screen.getByLabelText('الوزن القائم 1'), { target: { value: '418.600' } })
    fireEvent.change(screen.getByLabelText('وزن الغلاف 1'), { target: { value: '13.200' } })
    expect(screen.getByText('405.4')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('إجمالي يدوي 1'), { target: { value: '49450.00' } })
    fireEvent.change(screen.getByLabelText('خصم الفاتورة (جنيه - اختياري)'), { target: { value: '450.00' } })
    fireEvent.change(screen.getByLabelText('المدفوع للمورد الآن (جنيه)'), { target: { value: '10000.00' } })
    expect(screen.getByText('49,000.00')).toBeInTheDocument()
    expect(screen.getByText('39,000.00')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('طريقة الدفع الفوري'), { target: { value: 'instapay' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ فاتورة الشراء' }))

    await waitFor(() => {
      expect(purchasesApi.createPurchaseInvoiceRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          party_id: 1,
          discount: '450.00',
          paid_amount: '10000.00',
          payment_method: 'instapay',
        }),
        expect.any(String),
      )
      expect(
        screen.getByText('تم حفظ فاتورة الشراء PINV-000001 وإضافة البضاعة للمخزن بنجاح'),
      ).toBeInTheDocument()
    })
  })

  it('hides cancel confirmation after cancellation and preserves custom subtotal when copying', async () => {
    vi.mocked(purchasesApi.cancelPurchaseInvoiceRequest).mockResolvedValue({
      ...sampleInvoice,
      status: 'cancelled',
    })

    renderPurchases()
    expect((await screen.findAllByText('PINV-000001')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getAllByRole('button', { name: 'التفاصيل' })[0])
    expect(screen.getByText(/إجمالي حساب المورد بعد الفاتورة/)).toBeInTheDocument()
    expect(screen.getByText('130,880.00')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'إلغاء الفاتورة' }))
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد إلغاء الفاتورة' }))

    await waitFor(() => {
      expect(purchasesApi.cancelPurchaseInvoiceRequest).toHaveBeenCalledWith(1)
      expect(screen.queryByRole('button', { name: 'تأكيد إلغاء الفاتورة' })).not.toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'نسخ كفاتورة جديدة' }))
    expect(screen.getByText('فاتورة شراء جديدة (منسوخة من فاتورة سابقة)')).toBeInTheDocument()
    expect(screen.getByLabelText('الوزن القائم 1')).toHaveValue('418.6')
    expect(screen.getByLabelText('إجمالي يدوي 1')).toHaveValue('49450.00')
  })

  it('shows API 422 error on save, tare guard, status empty state, and search empty state', async () => {
    vi.mocked(purchasesApi.fetchPurchaseInvoices).mockImplementation(async (filters) => {
      if (filters.status === 'cancelled' || filters.search) {
        return {
          success: true,
          data: [],
          summary: { posted_count: 1, cancelled_count: 0, total_posted_amount: '49450.00' },
          meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 },
        }
      }
      return {
        success: true,
        data: [sampleInvoice],
        summary: { posted_count: 1, cancelled_count: 0, total_posted_amount: '49450.00' },
        meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
      }
    })
    vi.mocked(purchasesApi.createPurchaseInvoiceRequest).mockRejectedValueOnce(
      new AxiosError('Unprocessable', '422', undefined, undefined, {
        status: 422,
        statusText: 'Unprocessable Entity',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { success: false, message: 'هذا المورد موقوف حالياً ولا يمكن إصدار فاتورة جديدة له' },
      }),
    )

    renderPurchases()
    expect((await screen.findAllByText('PINV-000001')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole('tab', { name: 'ملغاة' }))
    expect(await screen.findByText('لا توجد فواتير ملغاة')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'عرض كل الفواتير' }))
    expect((await screen.findAllByText('PINV-000001')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole('button', { name: 'فاتورة شراء جديدة' }))
    const supplierInput2 = screen.getByLabelText('المورد')
    fireEvent.focus(supplierInput2)
    const supplierOption2 = await screen.findByRole('button', { name: /شركة إيمان وشيرين/ })
    fireEvent.mouseDown(supplierOption2)
    fireEvent.change(screen.getByLabelText('صنف السطر 1'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('الوزن القائم 1'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('وزن الغلاف 1'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('سعر السطر 1'), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ فاتورة الشراء' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'خصم الغلاف يجب أن يكون أقل من الوزن القائم في السطر رقم 1',
    )

    fireEvent.change(screen.getByLabelText('وزن الغلاف 1'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ فاتورة الشراء' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'هذا المورد موقوف حالياً ولا يمكن إصدار فاتورة جديدة له',
    )
  })
})
