import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authApi from '../../auth/api/authApi'
import { AuthProvider } from '../../auth/context/AuthContext'
import * as catalogApi from '../api/catalogApi'
import { InventoryPage } from './InventoryPage'
import * as productionApi from '../../production/api/productionApi'

vi.mock('../../auth/api/authApi', async (importOriginal) => {
  const actual = await importOriginal<typeof authApi>()
  return { ...actual, fetchMeRequest: vi.fn() }
})

vi.mock('../api/catalogApi', async (importOriginal) => {
  const actual = await importOriginal<typeof catalogApi>()
  return { ...actual, fetchItems: vi.fn(), fetchItemDetail: vi.fn() }
})

vi.mock('../../production/api/productionApi', async (importOriginal) => {
  const actual = await importOriginal<typeof productionApi>()
  return {
    ...actual,
    fetchProductionBatches: vi.fn(),
    createProductionBatchRequest: vi.fn(),
    fetchShopFloorIssues: vi.fn(),
    fetchStockAdjustments: vi.fn(),
    fetchItemMovements: vi.fn(),
  }
})

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <InventoryPage />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('InventoryPage production and movement tabs', () => {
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

    vi.mocked(catalogApi.fetchItems).mockResolvedValue({
      success: true,
      data: [
        {
          id: 1,
          code: 'FIN-0001',
          name: 'بيجامة زرار',
          type: 'finished',
          unit: 'dozen',
          pieces_per_unit: 12,
          description: null,
          current_stock: '7.500',
          damaged_stock: '0.000',
          min_stock: '0.000',
          is_low_stock: false,
          default_cost_price: '406.00',
          default_sale_price: '1710.00',
          is_active: true,
          packaging_defaults: [],
        },
      ],
      summary: { total_items: 1, low_stock_count: 0, fabric_count: 0, supply_count: 0, finished_count: 1 },
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
    })

    vi.mocked(productionApi.fetchProductionBatches).mockResolvedValue({
      success: true,
      data: [],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 },
    })

    vi.mocked(productionApi.fetchShopFloorIssues).mockResolvedValue({
      success: true,
      data: [],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 },
    })

    vi.mocked(productionApi.fetchStockAdjustments).mockResolvedValue({
      success: true,
      data: [],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 },
    })

    vi.mocked(productionApi.fetchItemMovements).mockResolvedValue({
      success: true,
      data: [
        {
          id: 1,
          item_id: 1,
          stock_lot_id: 1,
          stock_bucket: 'normal',
          direction: 'in',
          quantity: '7.500',
          unit_cost: '406.0000',
          stock_after: '7.500',
          reference_type: 'production_batch',
          reference_id: 1,
          notes: 'تقفيل شيفت PRD-000001',
          created_at: '2026-12-20T12:00:00Z',
        },
      ],
      meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 },
    })
  })

  it('opens item movements modal and switches between production, issues, and adjustments tabs', async () => {
    renderPage()
    expect((await screen.findAllByText('بيجامة زرار')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getAllByRole('button', { name: 'الحركة' })[0])
    expect(await screen.findByText('تقفيل شيفت')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }))

    fireEvent.click(screen.getByRole('tab', { name: 'تقفيل الشيفت' }))
    await waitFor(() => {
      expect(screen.getByText('لا توجد أذون تقفيل مسجلة بعد')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('tab', { name: 'صرف للصالة' }))
    expect(await screen.findByText('لا توجد أذون صرف للصالة بعد')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'تسوية جرد وتوالف' }))
    expect(await screen.findByText('لا توجد تسويات مخزن مسجلة بعد')).toBeInTheDocument()
  })
})
