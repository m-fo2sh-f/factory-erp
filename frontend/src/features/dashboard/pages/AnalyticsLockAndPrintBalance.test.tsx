import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { apiClient } from '../../../shared/api/client'
import { PartyLedgerPrintView } from '../../payments/components/PartyLedgerPrintView'
import { PurchaseInvoicePrintView } from '../../purchases/components/PurchaseInvoicePrintView'
import { SalesInvoicePrintView } from '../../sales/components/SalesInvoicePrintView'
import { DashboardPage } from './DashboardPage'

let mockFactoryKey = 'factory_1'

vi.mock('../../auth/hooks/useAuth', () => ({
  useAuth: () => ({ factoryKey: mockFactoryKey, settings: null }),
}))

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return {
    client,
    ...render(
      <MemoryRouter>
        <QueryClientProvider client={client}>{ui}</QueryClientProvider>
      </MemoryRouter>,
    ),
  }
}

describe('Analytics password gate & previous balance print display', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    mockFactoryKey = 'factory_1'
  })

  it('keeps stats hidden before unlock, rejects wrong password, cancels cleanly, unlocks with header, and re-locks on factory switch and remount', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
      if (url === '/analytics/overview') {
        return {
          data: {
            success: true,
            data: {
              low_stock_items: [{ id: 9, name: 'خيط ناقص', unit: 'piece', current_stock: '1.000', min_stock: '5.000' }],
              pending_cheques: [],
              top_creditors: [],
              top_debtors: [],
            },
          },
        }
      }
      return {
        data: {
          success: true,
          data: {
            from: '2026-12-01',
            to: '2026-12-28',
            net_sales: '28800.00',
            net_purchases: '44000.00',
            expenses: '0.00',
            cogs: '0.00',
            gross_profit: '28800.00',
            net_profit: '28800.00',
            receivables: '2000.00',
            payables: '4000.00',
            low_stock_items: [],
            pending_cheques: [],
            top_creditors: [],
            top_debtors: [],
          },
        },
      }
    })

    const postSpy = vi.spyOn(apiClient, 'post')
      .mockRejectedValueOnce(new AxiosError('Unprocessable', '422', undefined, undefined, {
        status: 422,
        statusText: 'Unprocessable Entity',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { success: false, message: 'كلمة المرور غير صحيحة — ستبقى الإحصائيات مخفية' },
      }))
      .mockResolvedValueOnce({
        data: { success: true, data: { unlocked: true, unlock_token: 'tok-secret-1' } },
      })

    const view = wrap(<DashboardPage />)

    // Hidden by default: ONLY the 6 KPI cards are locked & /analytics/summary is NOT called; overview IS visible!
    expect(screen.getByText('الإحصائيات محمية بكلمة المرور')).toBeInTheDocument()
    expect(await screen.findByText('تنبيهات النواقص بالمخزن')).toBeInTheDocument()
    expect(screen.getByText('خيط ناقص')).toBeInTheDocument()
    expect(getSpy).not.toHaveBeenCalledWith('/analytics/summary', expect.anything())
    expect(screen.queryByText('28,800.00')).not.toBeInTheDocument()

    // Cancel leaves it hidden
    fireEvent.change(screen.getByLabelText('كلمة مرور حسابك'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }))
    expect(screen.getByLabelText('كلمة مرور حسابك')).toHaveValue('')
    expect(getSpy).not.toHaveBeenCalledWith('/analytics/summary', expect.anything())

    // Wrong password shows error & keeps stats hidden
    fireEvent.change(screen.getByLabelText('كلمة مرور حسابك'), { target: { value: 'wrong' } })
    fireEvent.click(screen.getByRole('button', { name: 'إظهار الإحصائيات' }))
    await waitFor(() => {
      expect(screen.getAllByText(/كلمة المرور غير صحيحة/).length).toBeGreaterThanOrEqual(1)
    })
    expect(getSpy).not.toHaveBeenCalledWith('/analytics/summary', expect.anything())

    // Correct password unlocks & fetches with X-Analytics-Unlock header (NEVER stored in localStorage/sessionStorage!)
    fireEvent.change(screen.getByLabelText('كلمة مرور حسابك'), { target: { value: 'right-pass' } })
    fireEvent.click(screen.getByRole('button', { name: 'إظهار الإحصائيات' }))
    await waitFor(() => {
      expect(screen.getAllByText('28,800.00').length).toBeGreaterThanOrEqual(1)
    })
    expect(postSpy).toHaveBeenLastCalledWith('/analytics/unlock', { password: 'right-pass' })
    expect(getSpy).toHaveBeenCalledWith(
      '/analytics/summary',
      expect.objectContaining({ headers: { 'X-Analytics-Unlock': 'tok-secret-1' } }),
    )
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)

    // Switching factory immediately re-locks!
    mockFactoryKey = 'factory_2'
    view.rerender(
      <MemoryRouter>
        <QueryClientProvider client={view.client}>
          <DashboardPage />
        </QueryClientProvider>
      </MemoryRouter>,
    )
    expect(screen.getByText('الإحصائيات محمية بكلمة المرور')).toBeInTheDocument()
    expect(screen.queryByText('28,800.00')).not.toBeInTheDocument()

    // Remounting (simulating page refresh) starts locked again
    view.unmount()
    wrap(<DashboardPage />)
    expect(screen.getByText('الإحصائيات محمية بكلمة المرور')).toBeInTheDocument()
  })

  it('prints exact previous balance with direction and remaining on sales, purchase, and ledger A4 views (including zero and cancelled)', () => {
    const sales = {
      id: 1, invoice_number: '000001', party_id: 1, trader_name: 'تاجر عبايات', trader_phone: null,
      invoice_date: '2026-12-27', packages_count: null, subtotal: '28800.00', discount: '0.00',
      total_amount: '28800.00', paid_amount: '20000.00', remaining_amount: '8800.00',
      previous_balance_snapshot: '2000.00', total_with_previous: '10800.00', total_cogs: '0.00',
      status: 'posted' as const, notes: null, items: [],
    }
    const testSettings = {
      id: 1,
      factory_name: 'مصنع الطنطاوي',
      subtitle: 'للملابس الداخلية',
      management_line: 'تحت إدارة الحاج كمال الطنطاوي',
      phones: null,
      address: null,
      invoice_footer_notes: null,
    }
    const r1 = render(<SalesInvoicePrintView invoice={sales} settings={testSettings} />)
    expect(r1.getByText('تحت إدارة الحاج كمال الطنطاوي')).toBeInTheDocument()
    expect(r1.getByText(/رصيد سابق \(مستحق للمصنع\)/)).toBeInTheDocument()
    expect(r1.getByText('2,000.00')).toBeInTheDocument()
    expect(r1.getByText('8,800.00')).toBeInTheDocument()
    expect(r1.getByText('10,800.00')).toBeInTheDocument()
    r1.unmount()

    const rZero = render(
      <SalesInvoicePrintView
        invoice={{ ...sales, previous_balance_snapshot: '0.00', total_with_previous: '8800.00', status: 'cancelled' }}
        settings={null}
      />,
    )
    expect(rZero.getByText(/فاتورة ملغاة/)).toBeInTheDocument()
    expect(rZero.getByText(/رصيد سابق \(حساب خالص\)/)).toBeInTheDocument()
    expect(rZero.getByText('0.00')).toBeInTheDocument()
    rZero.unmount()

    const purchase = {
      id: 1, invoice_number: 'PINV-000001', supplier_invoice_ref: null, party_id: 2,
      supplier_name: 'مورد قماش عبايات', supplier_phone: null, invoice_date: '2026-12-27',
      subtotal: '40000.00', discount: '0.00', total_amount: '40000.00', paid_amount: '20000.00',
      remaining_amount: '20000.00', previous_balance_snapshot: '4000.00', total_with_previous: '24000.00',
      status: 'posted' as const, notes: null, items: [], created_at: '2026-12-27T19:09:10+02:00',
    }
    const r2 = render(<PurchaseInvoicePrintView invoice={purchase} settings={null} />)
    expect(r2.getByText(/رصيد سابق \(مستحق للمورد\)/)).toBeInTheDocument()
    expect(r2.getByText('4,000.00')).toBeInTheDocument()
    expect(r2.getByText('24,000.00')).toBeInTheDocument()
    r2.unmount()

    const r3 = render(
      <PartyLedgerPrintView
        party={{
          id: 1, name: 'تاجر عبايات', phone: null, address: null, type: 'trader',
          supplier_category: null, opening_balance: '2000.00', current_balance: '-2000.00',
          notes: null, is_active: true,
        }}
        ledger={{
          party: { id: 1, name: 'تاجر عبايات', phone: null, type: 'trader', current_balance: '-2000.00' },
          from: null, to: null, opening_balance: '2000.00', total_additions: '28800.00',
          total_deductions: '32800.00', closing_balance: '-2000.00', entries: [],
        }}
        settings={null}
        from=""
        to=""
        printDate="2026-12-28"
      />,
    )
    expect(r3.getByText('رصيد سابق')).toBeInTheDocument()
    expect(r3.getAllByText('2,000.00').length).toBeGreaterThanOrEqual(2)
    expect(r3.getByText('مستحق للمصنع')).toBeInTheDocument()
  })

  it('shows signed negative net balances with updated labels for traders and suppliers', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          from: '2026-12-01',
          to: '2026-12-28',
          net_sales: '0.00',
          net_purchases: '0.00',
          expenses: '0.00',
          cogs: '0.00',
          gross_profit: '0.00',
          net_profit: '0.00',
          receivables: '-2000.00',
          payables: '-1500.00',
          low_stock_items: [],
          pending_cheques: [],
          top_creditors: [],
          top_debtors: [],
        },
      },
    })
    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: { success: true, data: { unlocked: true, unlock_token: 'tok-net-1' } },
    })

    wrap(<DashboardPage />)
    fireEvent.change(screen.getByLabelText('كلمة مرور حسابك'), { target: { value: 'right-pass' } })
    fireEvent.click(screen.getByRole('button', { name: 'إظهار الإحصائيات' }))

    await waitFor(() => {
      expect(screen.getByText('صافي أرصدة التجار')).toBeInTheDocument()
    })
    expect(screen.getByText('صافي أرصدة الموردين')).toBeInTheDocument()
    expect(screen.getByText('-2,000.00')).toBeInTheDocument()
    expect(screen.getByText('-1,500.00')).toBeInTheDocument()
  })
})
