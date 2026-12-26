import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as catalogApi from '../../catalog/api/catalogApi'
import { ItemFormModal } from '../../catalog/components/ItemFormModal'
import * as partiesApi from '../../parties/api/partiesApi'
import { PartyFormModal } from '../../parties/components/PartyFormModal'
import { PurchaseInvoicePrintView } from '../../purchases/components/PurchaseInvoicePrintView'
import { SalesInvoiceFormModal } from '../../sales/components/SalesInvoiceFormModal'
import { SalesInvoicePrintView } from '../../sales/components/SalesInvoicePrintView'
import * as salesApi from '../../sales/api/salesApi'
import { ReturnPrintView } from '../components/ReturnPrintView'

vi.mock('../../auth/hooks/useAuth', () => ({
  useAuth: () => ({ factoryKey: 'factory_1', user: { id: 1, role: 'owner', name: 'مالك' } }),
}))

vi.mock('../../parties/api/partiesApi', async () => {
  const actual = await vi.importActual<typeof import('../../parties/api/partiesApi')>('../../parties/api/partiesApi')
  return { ...actual, createPartyRequest: vi.fn(), fetchParties: vi.fn() }
})

vi.mock('../../catalog/api/catalogApi', async () => {
  const actual = await vi.importActual<typeof import('../../catalog/api/catalogApi')>('../../catalog/api/catalogApi')
  return { ...actual, createItemRequest: vi.fn(), fetchItems: vi.fn() }
})

vi.mock('../../sales/api/salesApi', async () => {
  const actual = await vi.importActual<typeof import('../../sales/api/salesApi')>('../../sales/api/salesApi')
  return { ...actual, createSalesInvoiceRequest: vi.fn() }
})

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

describe('Loop 8 Final Critical Regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(partiesApi.fetchParties).mockResolvedValue({
      success: true,
      data: [{
        id: 1, name: 'تاجر 8', phone: null, address: null, type: 'trader',
        supplier_category: null, opening_balance: '0.00', current_balance: '0.00',
        notes: null, is_active: true,
      }],
      summary: { total_traders_balance: '0.00', total_suppliers_balance: '0.00' },
      meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 },
    })
    vi.mocked(catalogApi.fetchItems).mockResolvedValue({
      success: true,
      data: [{
        id: 5, code: 'FIN-8', name: 'موديل 8', type: 'finished', unit: 'piece',
        pieces_per_unit: 1, description: null, current_stock: '50.000', damaged_stock: '0.000',
        min_stock: '0.000', is_low_stock: false, default_cost_price: '50.00',
        default_sale_price: '100.00', is_active: true,
      }],
      summary: { total_items: 1, low_stock_count: 0, fabric_count: 0, supply_count: 0, finished_count: 1 },
      meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 },
    })
  })

  it('reuses exact Idempotency-Key on retry after timeout when creating party and item', async () => {
    vi.mocked(partiesApi.createPartyRequest)
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({
        id: 1, name: 'تاجر صامد', phone: null, address: null, type: 'trader',
        supplier_category: null, opening_balance: '0.00', current_balance: '0.00',
        notes: null, is_active: true,
      })

    wrap(<PartyFormModal defaultType="trader" editingParty={null} onClose={() => {}} onSaved={() => {}} />)
    fireEvent.change(screen.getByLabelText('اسم التاجر'), { target: { value: 'تاجر صامد' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الحساب' }))
    await waitFor(() => expect(partiesApi.createPartyRequest).toHaveBeenCalledTimes(1))
    const firstPartyKey = vi.mocked(partiesApi.createPartyRequest).mock.calls[0]?.[1]
    expect(typeof firstPartyKey).toBe('string')

    fireEvent.click(screen.getByRole('button', { name: 'حفظ الحساب' }))
    await waitFor(() => expect(partiesApi.createPartyRequest).toHaveBeenCalledTimes(2))
    expect(vi.mocked(partiesApi.createPartyRequest).mock.calls[1]?.[1]).toBe(firstPartyKey)

    vi.mocked(catalogApi.createItemRequest)
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({
        id: 9, code: 'F-9', name: 'قماش صامد', type: 'fabric', unit: 'kg',
        pieces_per_unit: 1, description: null, current_stock: '0.000', damaged_stock: '0.000',
        min_stock: '0.000', is_low_stock: false, default_cost_price: '0.00',
        default_sale_price: null, is_active: true,
      })
    wrap(<ItemFormModal defaultType="fabric" editingItem={null} onClose={() => {}} onSaved={() => {}} />)
    fireEvent.change(screen.getByLabelText('اسم الصنف'), { target: { value: 'قماش صامد' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الصنف' }))
    await waitFor(() => expect(catalogApi.createItemRequest).toHaveBeenCalledTimes(1))
    const firstItemKey = vi.mocked(catalogApi.createItemRequest).mock.calls[0]?.[1]
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الصنف' }))
    await waitFor(() => expect(catalogApi.createItemRequest).toHaveBeenCalledTimes(2))
    expect(vi.mocked(catalogApi.createItemRequest).mock.calls[1]?.[1]).toBe(firstItemKey)
  })

  it('locks PartyFormModal inputs inside disabled fieldset while saving', async () => {
    vi.mocked(partiesApi.createPartyRequest).mockImplementation(() => new Promise(() => {}))
    wrap(<PartyFormModal defaultType="trader" editingParty={null} onClose={() => {}} onSaved={() => {}} />)
    fireEvent.change(screen.getByLabelText('اسم التاجر'), { target: { value: 'قفل الحقول' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الحساب' }))
    await waitFor(() => expect(screen.getByLabelText('اسم التاجر')).toBeDisabled())
  })

  it('blocks saving sales invoice when deferred cheque is toggled on with empty or zero amount', async () => {
    wrap(<SalesInvoiceFormModal copyFrom={null} onClose={() => {}} onSaved={() => {}} />)
    fireEvent.focus(screen.getByLabelText('التاجر'))
    fireEvent.mouseDown(await screen.findByRole('button', { name: /تاجر 8/ }))

    fireEvent.focus(screen.getByLabelText('الموديل #1'))
    fireEvent.mouseDown(await screen.findByRole('button', { name: /موديل 8/ }))
    fireEvent.change(screen.getByLabelText('الكمية (قطعة)'), { target: { value: '5' } })

    fireEvent.click(screen.getByRole('checkbox', { name: /شيك آجل/ }))
    fireEvent.click(screen.getByRole('button', { name: 'حفظ فاتورة البيع' }))

    await waitFor(() => {
      expect(screen.getAllByText(/يرجى إدخال قيمة شيك آجل صحيحة أكبر من صفر/).length).toBeGreaterThanOrEqual(1)
    })
    expect(salesApi.createSalesInvoiceRequest).not.toHaveBeenCalled()
  })

  it('prints clear cancelled banner on sales, purchase, and return print views', () => {
    const baseSales = {
      id: 1, invoice_number: 'SINV-1', party_id: 1, trader_name: 'تاجر', trader_phone: null,
      invoice_date: '2026-12-26', packages_count: null, subtotal: '100.00', discount: '0.00',
      total_amount: '100.00', paid_amount: '0.00', remaining_amount: '100.00',
      previous_balance_snapshot: '0.00', total_with_previous: '100.00', total_cogs: '50.00',
      status: 'cancelled' as const, notes: null, items: [],
    }
    const basePurchase = {
      id: 2, invoice_number: 'PINV-2', supplier_invoice_ref: null, party_id: 1,
      supplier_name: 'مورد', supplier_phone: null, invoice_date: '2026-12-26',
      subtotal: '100.00', discount: '0.00', total_amount: '100.00', paid_amount: '0.00',
      remaining_amount: '100.00', previous_balance_snapshot: '0.00', total_with_previous: '100.00',
      status: 'cancelled' as const, notes: null, items: [], created_at: '2026-12-26T10:00:00Z',
    }
    const baseReturn = {
      id: 3, return_number: 'SRT-3', type: 'sales_return' as const, party_id: 1, party_name: 'تاجر',
      original_invoice_id: null, is_legacy: false, legacy_reason: null, return_date: '2026-12-26',
      total_amount: '50.00', refunded_amount: '0.00', status: 'cancelled' as const, notes: null, items: [],
    }

    const r1 = render(<SalesInvoicePrintView invoice={baseSales} settings={null} />)
    expect(r1.getByText(/فاتورة ملغاة/)).toBeInTheDocument()
    r1.unmount()

    const r2 = render(<PurchaseInvoicePrintView invoice={basePurchase} settings={null} />)
    expect(r2.getByText(/فاتورة ملغاة/)).toBeInTheDocument()
    r2.unmount()

    const r3 = render(<ReturnPrintView doc={baseReturn} />)
    expect(r3.getByText(/فاتورة مرتجع ملغاة/)).toBeInTheDocument()
  })
})
