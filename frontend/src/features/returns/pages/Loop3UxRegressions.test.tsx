import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../../../shared/api/client'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { AttachmentsPanel } from '../../attachments/components/AttachmentsPanel'
import * as authApi from '../../auth/api/authApi'
import { AuthProvider } from '../../auth/context/AuthContext'
import * as catalogApi from '../../catalog/api/catalogApi'
import { ItemSearchSelect } from '../../catalog/components/ItemSearchSelect'
import * as partiesApi from '../../parties/api/partiesApi'
import { PartyLedgerPrintView } from '../../payments/components/PartyLedgerPrintView'
import { PurchaseInvoiceFormModal } from '../../purchases/components/PurchaseInvoiceFormModal'
import * as salesApi from '../../sales/api/salesApi'
import { SalesInvoiceFormModal } from '../../sales/components/SalesInvoiceFormModal'
import { ReturnFormModal } from '../components/ReturnFormModal'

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

function wrap(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <AuthProvider>{node}</AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

describe('Loop 3 Acceptance & Audit Regressions', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    window.sessionStorage.setItem('tantawi_tab_factory', 'factory_1')
    window.localStorage.setItem('tantawi_token_factory_1', 'tok')
    vi.clearAllMocks()

    vi.mocked(authApi.fetchMeRequest).mockResolvedValue({
      factory: 'factory_1',
      // Deliberately omit role to prove fail-closed behavior!
      user: { id: 1, name: 'مستخدم بدون دور', username: 'norole', is_active: true },
      settings: { id: 1, factory_name: 'مصنع الطنطاوي 1', subtitle: 'للملابس الداخلية', phones: '0100', address: 'المحلة', invoice_footer_notes: null },
    })
    vi.mocked(partiesApi.fetchParties).mockResolvedValue({
      success: true,
      data: [{ id: 1, name: 'تاجر تجربة', phone: null, address: null, type: 'trader', supplier_category: null, opening_balance: '0.00', current_balance: '0.00', notes: null, is_active: true }],
      summary: { total_traders_balance: '0.00', total_suppliers_balance: '0.00' },
      meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 },
    })
    vi.mocked(catalogApi.fetchItems).mockResolvedValue({
      success: true,
      data: [
        { id: 5, code: 'FIN-123', name: 'عباية 123', type: 'finished', unit: 'piece', pieces_per_unit: 1, description: null, current_stock: '50.000', damaged_stock: '0.000', min_stock: '0.000', is_low_stock: false, default_cost_price: '20.00', default_sale_price: '100.00', is_active: true },
        { id: 6, code: 'FIN-999', name: 'بيجامة فخمة', type: 'finished', unit: 'piece', pieces_per_unit: 1, description: null, current_stock: '50.000', damaged_stock: '0.000', min_stock: '0.000', is_low_stock: false, default_cost_price: '30.00', default_sale_price: '150.00', is_active: true },
      ],
      summary: { total_items: 2, low_stock_count: 0, fabric_count: 0, supply_count: 0, finished_count: 2 },
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 2 },
    })
  })

  it('ItemSearchSelect normalizes Arabic digits, prevents Enter during pending debounce, and selects via keyboard', async () => {
    const onSelect = vi.fn()
    wrap(<ItemSearchSelect id="item_s" label="الصنف" itemType="finished" selectedId="" onSelect={onSelect} />)

    const input = screen.getByLabelText('الصنف')
    fireEvent.focus(input)
    expect(await screen.findByText('بيجامة فخمة')).toBeInTheDocument()

    // Type Arabic-Indic digits: Enter immediately during debounce must NOT choose stale result!
    fireEvent.change(input, { target: { value: '١٢٣' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).not.toHaveBeenCalled()

    await waitFor(() => {
      expect(catalogApi.fetchItems).toHaveBeenCalledWith(
        expect.objectContaining({ search: '123', type: 'finished', per_page: 25 }),
        expect.anything(),
      )
    })

    await screen.findByRole('button', { name: /عباية 123/ })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledWith('5', expect.objectContaining({ code: 'FIN-123' }))
  })

  it('ItemSearchSelect shows explicit error message when API fails instead of empty state', async () => {
    vi.mocked(catalogApi.fetchItems).mockRejectedValueOnce(new Error('network'))
    wrap(<ItemSearchSelect id="item_err" label="الصنف" selectedId="" onSelect={vi.fn()} />)
    fireEvent.focus(screen.getByLabelText('الصنف'))
    expect(await screen.findByText(/تعذر تحميل الأصناف/)).toBeInTheDocument()
  })

  it('SalesInvoiceFormModal renders Laravel items.0.quantity error directly beside the cell and focuses it', async () => {
    vi.mocked(salesApi.createSalesInvoiceRequest).mockRejectedValueOnce(
      new AxiosError('Unprocessable', '422', undefined, undefined, {
        status: 422,
        statusText: 'Unprocessable',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: {
          success: false,
          message: 'بيانات غير صالحة',
          errors: { 'items.0.quantity': ['الرصيد المتاح في المخزن 2 قطعة فقط'] },
        },
      }),
    )

    wrap(<SalesInvoiceFormModal copyFrom={null} onClose={vi.fn()} onSaved={vi.fn()} />)
    fireEvent.focus(screen.getByLabelText('التاجر'))
    fireEvent.mouseDown(await screen.findByRole('button', { name: /تاجر تجربة/ }))
    fireEvent.focus(screen.getByLabelText('الموديل #1'))
    fireEvent.mouseDown(await screen.findByRole('button', { name: /عباية 123/ }))
    fireEvent.change(screen.getByLabelText('الكمية (قطعة)'), { target: { value: '50' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ فاتورة البيع' }))

    await waitFor(() => {
      const qtyInput = screen.getByLabelText('الكمية (قطعة)')
      expect(qtyInput).toHaveAttribute('aria-invalid', 'true')
      expect(document.activeElement).toBe(qtyInput)
      expect(screen.getAllByText('الرصيد المتاح في المخزن 2 قطعة فقط').length).toBeGreaterThanOrEqual(2)
    })
  })

  it('PurchaseInvoiceFormModal preserves copied item initialLabel before searching', () => {
    wrap(
      <PurchaseInvoiceFormModal
        copyFrom={{
          id: 1,
          invoice_number: 'PINV-000001',
          supplier_invoice_ref: null,
          party_id: 9,
          supplier_name: 'مورد قديم',
          supplier_phone: null,
          invoice_date: '2026-12-20',
          subtotal: '1000.00',
          discount: '0.00',
          total_amount: '1000.00',
          paid_amount: '0.00',
          remaining_amount: '1000.00',
          previous_balance_snapshot: '0.00',
          total_with_previous: '1000.00',
          status: 'posted',
          notes: null,
          created_at: null,
          items: [
            {
              id: 1,
              item_id: 99,
              item_name: 'قماش كريب نادر',
              item_unit: 'kg',
              item_type: 'fabric',
              rolls_count: 2,
              gross_quantity: '20.000',
              tare_weight: '1.000',
              quantity: '19.000',
              unit_price: '50.00',
              subtotal: '950.00',
            },
          ],
        }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('المورد')).toHaveValue('مورد قديم')
    expect(screen.getByLabelText('صنف السطر 1')).toHaveValue('قماش كريب نادر (كيلو)')
  })

  it('ModalDialog blocks Escape and Cancel button close while isSaving=true', () => {
    const onClose = vi.fn()
    render(
      <ModalDialog title="حفظ فاتورة" hasUnsavedChanges isSaving onClose={onClose}>
        <ModalFormActions onCancel={onClose} isSaving saveLabel="حفظ" />
      </ModalDialog>,
    )
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('AttachmentsPanel shows Error + Retry when list request fails (not empty state)', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('offline'))
    wrap(<AttachmentsPanel attachableType="sales_invoice" attachableId={1} />)
    expect(await screen.findByText(/تعذر تحميل المرفقات/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'إعادة المحاولة' })).toBeInTheDocument()
  })

  it('ReturnFormModal stays fail-closed when user role is missing/undefined', async () => {
    wrap(<ReturnFormModal tab="sales_return" onClose={vi.fn()} onSaved={vi.fn()} />)
    await waitFor(() => expect(authApi.fetchMeRequest).toHaveBeenCalled())
    expect(screen.queryByText(/مرتجع تاريخي بدون فاتورة أصلية/)).not.toBeInTheDocument()
  })

  it('PartyLedgerPrintView renders standalone A4 print block with header, totals, and multi-row lines', () => {
    const { container } = render(
      <PartyLedgerPrintView
        party={{ id: 1, name: 'شركة النور', phone: '01012345678', address: null, type: 'trader', supplier_category: null, opening_balance: '0.00', current_balance: '500.00', notes: null, is_active: true }}
        settings={{ id: 1, factory_name: 'مصنع الطنطاوي 1', subtitle: 'ملابس داخلية', phones: '0100', address: 'المحلة', invoice_footer_notes: null }}
        from="2026-12-01"
        to="2026-12-26"
        printDate="2026-12-26"
        ledger={{
          party: { id: 1, name: 'شركة النور', type: 'trader', phone: '01012345678', current_balance: '500.00' },
          from: '2026-12-01',
          to: '2026-12-26',
          opening_balance: '0.00',
          total_additions: '1000.00',
          total_deductions: '500.00',
          closing_balance: '500.00',
          entries: Array.from({ length: 40 }).map((_, i) => ({
            id: i + 1,
            transaction_date: '2026-12-20',
            entry_type: i % 2 === 0 ? 'sale' : 'payment',
            reference_type: i % 2 === 0 ? 'sales_invoice' : 'payment',
            reference_id: i + 1,
            reference_number: `DOC-${i + 1}`,
            description: i % 2 === 0 ? 'فاتورة بيع' : 'دفعة نقدي',
            addition: i % 2 === 0 ? '100.00' : '0.00',
            deduction: i % 2 === 1 ? '50.00' : '0.00',
            balance_after: '500.00',
            lines: [],
            payment_meta: null,
          })),
        }}
      />,
    )
    expect(container.querySelector('.print-only')).not.toBeNull()
    expect(screen.getByText('شركة النور')).toBeInTheDocument()
    expect(screen.getByText('مصنع الطنطاوي 1')).toBeInTheDocument()
    expect(container.querySelectorAll('tbody tr').length).toBe(40)
  })
})
