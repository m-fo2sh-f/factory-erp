import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../../../shared/api/client'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { AttachmentsPanel } from '../../attachments/components/AttachmentsPanel'
import * as authApi from '../../auth/api/authApi'
import { AuthProvider } from '../../auth/context/AuthContext'
import * as catalogApi from '../../catalog/api/catalogApi'
import { DashboardPage } from '../../dashboard/pages/DashboardPage'
import * as partiesApi from '../../parties/api/partiesApi'
import { DozenPiecesInput } from '../../sales/components/DozenPiecesInput'
import { SalesInvoiceFormModal } from '../../sales/components/SalesInvoiceFormModal'
import * as salesApi from '../../sales/api/salesApi'
import { ReturnFormModal } from '../components/ReturnFormModal'
import { MemoryRouter } from 'react-router-dom'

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

describe('Loop 2 UX & Reliability Regressions', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    window.sessionStorage.setItem('tantawi_tab_factory', 'factory_1')
    window.localStorage.setItem('tantawi_token_factory_1', 'tok')
    vi.clearAllMocks()

    vi.mocked(authApi.fetchMeRequest).mockResolvedValue({
      factory: 'factory_1',
      user: { id: 1, name: 'مشغل', username: 'op', role: 'operator', is_active: true },
      settings: { id: 1, factory_name: 'مصنع 1', subtitle: null, phones: null, address: null, invoice_footer_notes: null },
    })
    vi.mocked(partiesApi.fetchParties).mockResolvedValue({
      success: true,
      data: [{ id: 1, name: 'تاجر 1', phone: null, address: null, type: 'trader', supplier_category: null, opening_balance: '0.00', current_balance: '0.00', notes: null, is_active: true }],
      summary: { total_traders_balance: '0.00', total_suppliers_balance: '0.00' },
      meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 },
    })
    vi.mocked(catalogApi.fetchItems).mockResolvedValue({
      success: true,
      data: [{ id: 5, code: 'FIN-5', name: 'عباية', type: 'finished', unit: 'piece', pieces_per_unit: 1, description: null, current_stock: '100.000', damaged_stock: '0.000', min_stock: '0.000', is_low_stock: false, default_cost_price: '10.00', default_sale_price: '50.00', is_active: true }],
      summary: { total_items: 1, low_stock_count: 0, fabric_count: 0, supply_count: 0, finished_count: 1 },
      meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 },
    })
  })

  it('retains exact Idempotency-Key when retrying after network timeout on sales submit', async () => {
    const keys: string[] = []
    vi.mocked(salesApi.createSalesInvoiceRequest).mockImplementation(async (_payload, key) => {
      if (key) keys.push(key)
      if (keys.length === 1) {
        throw new AxiosError('Network Error', 'ERR_NETWORK', { method: 'post', headers: new AxiosHeaders() })
      }
      return {
        id: 10, invoice_number: '000010', party_id: 1, trader_name: 'تاجر 1', trader_phone: null,
        invoice_date: '2026-12-26', packages_count: null, subtotal: '50.00', discount: '0.00',
        total_amount: '50.00', paid_amount: '0.00', remaining_amount: '50.00',
        previous_balance_snapshot: '0.00', total_with_previous: '50.00', total_cogs: '10.00',
        status: 'posted', notes: null, items: [],
      }
    })

    wrap(<SalesInvoiceFormModal copyFrom={null} onClose={vi.fn()} onSaved={vi.fn()} />)
    fireEvent.focus(screen.getByLabelText('التاجر'))
    fireEvent.mouseDown(await screen.findByRole('button', { name: /تاجر 1/ }))
    fireEvent.focus(screen.getByLabelText('الموديل #1'))
    fireEvent.mouseDown(await screen.findByRole('button', { name: /عباية/ }))
    fireEvent.change(screen.getByLabelText('الكمية (قطعة)'), { target: { value: '1' } })

    fireEvent.click(screen.getByRole('button', { name: 'حفظ فاتورة البيع' }))
    expect(await screen.findByText(/انقطع الاتصال أثناء الحفظ/)).toBeInTheDocument()

    // Retry exact same submission -> MUST reuse identical Idempotency-Key!
    fireEvent.click(screen.getByRole('button', { name: 'حفظ فاتورة البيع' }))
    await waitFor(() => expect(keys).toHaveLength(2))
    expect(keys[0]).toBe(keys[1])
  })

  it('nested Escape closes ONLY the topmost modal and Cancel button triggers dirty guard', () => {
    const outerClose = vi.fn()
    const innerClose = vi.fn()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)

    render(
      <>
        <ModalDialog title="خارجي" hasUnsavedChanges onClose={outerClose}>
          <ModalFormActions onCancel={outerClose} isSaving={false} saveLabel="حفظ" />
        </ModalDialog>
        <ModalDialog title="داخلي" onClose={innerClose}>
          <span>محتوى داخلي</span>
        </ModalDialog>
      </>,
    )

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(innerClose).toHaveBeenCalledTimes(1)
    expect(outerClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }))
    expect(confirmSpy).toHaveBeenCalled()
    expect(outerClose).not.toHaveBeenCalled()
    confirmSpy.mockRestore()
  })

  it('normalizes Arabic-Indic digits inside DozenPiecesInput instead of stripping them', () => {
    const onChange = vi.fn()
    render(<DozenPiecesInput lineIndex={0} quantity="" targetUnit="piece" onChangeQuantity={onChange} />)
    fireEvent.change(screen.getByLabelText('دستة'), { target: { value: '٢' } })
    expect(onChange).toHaveBeenCalledWith('24', 24)
  })

  it('rejects HEIC files client-side before upload in AttachmentsPanel', async () => {
    const postSpy = vi.spyOn(apiClient, 'post')
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { success: true, data: [] } })

    const { container } = wrap(<AttachmentsPanel attachableType="sales_invoice" attachableId={1} />)
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    const heicFile = new File(['abc'], 'photo.heic', { type: 'image/heic' })
    fireEvent.change(input, { target: { files: [heicFile] } })

    expect(await screen.findByText(/HEIC\/HEIF/)).toBeInTheDocument()
    expect(postSpy).not.toHaveBeenCalled()
  })

  it('DashboardPage shows Error + Retry instead of fake zeros when API fails', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: { success: true, data: { unlocked: true, unlock_token: 'tok-l2' } },
    })
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('offline'))
    wrap(<DashboardPage />)
    fireEvent.change(screen.getByLabelText('كلمة مرور حسابك'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'إظهار الإحصائيات' }))
    expect(await screen.findByText(/لم تُعرض أصفار وهمية/)).toBeInTheDocument()
    expect(screen.queryByText('صافي المبيعات (بعد المرتجعات)')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'إعادة المحاولة' })).toBeInTheDocument()
  })

  it('ReturnFormModal hides legacy mode when role is operator (fail-closed) and shows fetch error', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('boom'))
    wrap(<ReturnFormModal tab="sales_return" onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.queryByText(/مرتجع تاريخي بدون فاتورة أصلية/)).not.toBeInTheDocument()

    fireEvent.focus(screen.getByLabelText('التاجر'))
    fireEvent.mouseDown(await screen.findByRole('button', { name: /تاجر 1/ }))
    expect(await screen.findByText(/تعذر تحميل الفواتير القابلة للإرجاع/)).toBeInTheDocument()
  })
})
