import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../../../shared/api/client'
import { AttachmentsPanel } from '../../attachments/components/AttachmentsPanel'
import * as authApi from '../../auth/api/authApi'
import { AuthProvider } from '../../auth/context/AuthContext'
import * as catalogApi from '../../catalog/api/catalogApi'
import { ItemSearchSelect } from '../../catalog/components/ItemSearchSelect'
import { PackagingDefaultsModal } from '../../catalog/components/PackagingDefaultsModal'
import { InvoiceChequeFields } from '../../payments/components/InvoiceChequeFields'
import { PurchaseInvoicePrintView } from '../../purchases/components/PurchaseInvoicePrintView'
import { ReturnsPage } from '../pages/ReturnsPage'
import { SalesInvoicePrintView } from '../../sales/components/SalesInvoicePrintView'

vi.mock('../../auth/api/authApi', async (importOriginal) => {
  const actual = await importOriginal<typeof authApi>()
  return { ...actual, fetchMeRequest: vi.fn() }
})
vi.mock('../../catalog/api/catalogApi', async (importOriginal) => {
  const actual = await importOriginal<typeof catalogApi>()
  return { ...actual, fetchItems: vi.fn() }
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

describe('Loop 6 Final Hardening Regressions', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    window.sessionStorage.setItem('tantawi_tab_factory', 'factory_1')
    window.localStorage.setItem('tantawi_token_factory_1', 'tok')
    vi.clearAllMocks()

    vi.mocked(authApi.fetchMeRequest).mockResolvedValue({
      factory: 'factory_1',
      user: { id: 1, name: 'مالك', username: 'admin', role: 'owner', is_active: true },
      settings: { id: 1, factory_name: 'مصنع الطنطاوي 1', subtitle: null, phones: null, address: null, invoice_footer_notes: 'شكراً لتعاملكم' },
    })
    vi.mocked(catalogApi.fetchItems).mockResolvedValue({
      success: true,
      data: [{ id: 10, code: 'SUP-1', name: 'كيس شفاف', type: 'supply', unit: 'piece', pieces_per_unit: 1, description: null, current_stock: '100.000', damaged_stock: '0.000', min_stock: '0.000', is_low_stock: false, default_cost_price: '1.00', default_sale_price: null, is_active: true }],
      summary: { total_items: 1, low_stock_count: 0, fabric_count: 0, supply_count: 1, finished_count: 0 },
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
    })
  })

  it('apiClient request interceptor does NOT fabricate a random Idempotency-Key', async () => {
    const reqHandler = (apiClient.interceptors.request as unknown as { handlers: Array<{ fulfilled: (cfg: Record<string, unknown>) => Record<string, unknown> }> }).handlers[0]!.fulfilled
    const headers = new Map<string, string>()
    const fakeCfg = {
      method: 'post',
      url: '/production-batches',
      headers: {
        set: (k: string, v: string) => headers.set(k, v),
        get: (k: string) => headers.get(k),
        delete: (k: string) => headers.delete(k),
      },
    }
    reqHandler(fakeCfg)
    expect(headers.get('Idempotency-Key')).toBeUndefined()
  })

  it('InvoiceChequeFields binds field error via aria-describedby and aria-invalid', () => {
    render(
      <InvoiceChequeFields
        idPrefix="sales"
        partyRole="trader"
        enabled
        onToggle={vi.fn()}
        amount="0"
        onAmountChange={vi.fn()}
        chequeNumber=""
        onChequeNumberChange={vi.fn()}
        dueDate=""
        onDueDateChange={vi.fn()}
        maxRemaining="100.00"
        errors={{ cheque_amount: 'قيمة الشيك يجب أن تكون أكبر من صفر', cheque_due_date: 'حدد تاريخ الاستحقاق' }}
      />,
    )
    const amt = screen.getByLabelText('قيمة الشيك الآجل (جنيه)')
    expect(amt).toHaveAttribute('aria-invalid', 'true')
    expect(amt).toHaveAttribute('aria-describedby', 'sales_cheque_amount_error')
    expect(screen.getByText('قيمة الشيك يجب أن تكون أكبر من صفر')).toHaveAttribute('id', 'sales_cheque_amount_error')
    expect(screen.getByLabelText('تاريخ استحقاق الشيك')).toHaveAttribute('aria-describedby', 'sales_cheque_due_error')
  })

  it('ItemSearchSelect clears formatted label on focus so backend query is clean', async () => {
    wrap(<ItemSearchSelect id="focus_test" label="الصنف" selectedId="10" initialLabel="كيس شفاف (قطعة)" onSelect={vi.fn()} />)
    const input = screen.getByLabelText('الصنف')
    expect(input).toHaveValue('كيس شفاف (قطعة)')
    fireEvent.focus(input)
    expect(input).toHaveValue('')
  })

  it('AttachmentsPanel rejects HEIC definitively without showing a misleading Retry button', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { success: true, data: [] } })
    const { container } = wrap(<AttachmentsPanel attachableType="sales_invoice" attachableId={1} />)
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'bad.heic', { type: 'image/heic' })] } })
    expect(await screen.findByText(/HEIC\/HEIF/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'إعادة المحاولة' })).not.toBeInTheDocument()
  })

  it('ReturnsPage shows Error + Retry instead of empty state on fetch failure', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('offline'))
    wrap(<ReturnsPage />)
    expect(await screen.findByText(/تعذر تحميل فواتير المرتجعات/)).toBeInTheDocument()
    expect(screen.queryByText('لا توجد فواتير مرتجع مسجلة')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'إعادة المحاولة' })).toBeInTheDocument()
  })

  it('PackagingDefaultsModal uses server-side ItemSearchSelect combobox (no native 100-cap select)', async () => {
    wrap(
      <PackagingDefaultsModal
        finishedItem={{
          id: 1, code: 'FIN-1', name: 'موديل', type: 'finished', unit: 'piece', pieces_per_unit: 1,
          description: null, current_stock: '10.000', damaged_stock: '0.000', min_stock: '0.000', is_low_stock: false,
          default_cost_price: '10.00', default_sale_price: '50.00', is_active: true,
          packaging_defaults: [{ id: 1, supply_item_id: 10, supply_item_name: 'كيس شفاف', supply_item_unit: 'piece', qty_per_piece: '1.000' }],
        }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    )
    const combo = screen.getByRole('combobox', { name: 'صنف التغليف 1' })
    expect(combo).toHaveValue('كيس شفاف (قطعة)')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('Sales and Purchase PrintViews render standalone tabular .print-only blocks with zero form controls', () => {
    const { container: sCont } = render(
      <SalesInvoicePrintView
        settings={{ id: 1, factory_name: 'مصنع 1', subtitle: null, phones: null, address: null, invoice_footer_notes: 'شكراً' }}
        invoice={{
          id: 1, invoice_number: '000001', party_id: 1, trader_name: 'تاجر', trader_phone: null,
          invoice_date: '2026-12-26', packages_count: 2, subtotal: '100.00', discount: '0.00', total_amount: '100.00',
          paid_amount: '0.00', remaining_amount: '100.00', previous_balance_snapshot: '0.00', total_with_previous: '100.00',
          total_cogs: '20.00', status: 'posted', notes: null,
          items: [{ id: 1, item_id: 1, item_name: 'عباية', item_unit: 'piece', stock_bucket: 'normal', quantity: '2.000', unit_price: '50.00', subtotal: '100.00', cogs_amount: '20.00' }],
        }}
      />,
    )
    expect(sCont.querySelector('.print-only table thead')).not.toBeNull()
    expect(sCont.querySelectorAll('input,select,button').length).toBe(0)

    const { container: pCont } = render(
      <PurchaseInvoicePrintView
        settings={{ id: 1, factory_name: 'مصنع 1', subtitle: null, phones: null, address: null, invoice_footer_notes: null }}
        invoice={{
          id: 1, invoice_number: 'PINV-000001', supplier_invoice_ref: '99', party_id: 1, supplier_name: 'مورد', supplier_phone: null,
          invoice_date: '2026-12-26', subtotal: '500.00', discount: '0.00', total_amount: '500.00',
          paid_amount: '0.00', remaining_amount: '500.00', previous_balance_snapshot: '0.00', total_with_previous: '500.00',
          status: 'posted', notes: null, created_at: null,
          items: [{ id: 1, item_id: 2, item_name: 'ميلتون', item_unit: 'kg', item_type: 'fabric', rolls_count: 1, gross_quantity: '10.000', tare_weight: '0.000', quantity: '10.000', unit_price: '50.00', subtotal: '500.00' }],
        }}
      />,
    )
    expect(pCont.querySelector('.print-only table thead')).not.toBeNull()
    expect(pCont.querySelectorAll('input,select,button').length).toBe(0)
  })
})
