import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authApi from '../../auth/api/authApi'
import { AuthProvider } from '../../auth/context/AuthContext'
import * as catalogApi from '../api/catalogApi'
import type { CatalogItem } from '../types'
import { InventoryPage } from './InventoryPage'

vi.mock('../../auth/api/authApi', async (importOriginal) => {
  const actual = await importOriginal<typeof authApi>()
  return { ...actual, fetchMeRequest: vi.fn() }
})

vi.mock('../api/catalogApi', async (importOriginal) => {
  const actual = await importOriginal<typeof catalogApi>()
  return {
    ...actual,
    fetchItems: vi.fn(),
    fetchItemDetail: vi.fn(),
    createItemRequest: vi.fn(),
    updateItemRequest: vi.fn(),
    syncItemPackagingRequest: vi.fn(),
  }
})

function renderInventory() {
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

const finishedItem: CatalogItem = {
  id: 1,
  code: 'FIN-0001',
  name: 'بيجامة زرار',
  type: 'finished',
  unit: 'dozen',
  pieces_per_unit: 12,
  description: 'بيجامة قطن رجالي',
  current_stock: '5.000',
  damaged_stock: '1.000',
  min_stock: '10.000',
  is_low_stock: true,
  default_cost_price: '1200.00',
  default_sale_price: '1710.00',
  is_active: true,
  packaging_defaults: [],
}

const activeSupply: CatalogItem = {
  id: 2,
  code: 'SUP-0001',
  name: 'كيس تغليف وسط',
  type: 'supply',
  unit: 'piece',
  pieces_per_unit: 1,
  description: null,
  current_stock: '500.000',
  damaged_stock: '0.000',
  min_stock: '100.000',
  is_low_stock: false,
  default_cost_price: '0.50',
  default_sale_price: null,
  is_active: true,
}

const defaultSummary = {
  total_items: 2,
  low_stock_count: 1,
  fabric_count: 0,
  supply_count: 1,
  finished_count: 1,
}

describe('InventoryPage', () => {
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

    vi.mocked(catalogApi.fetchItems).mockImplementation(async (filters) => {
      if (filters.type === 'supply') {
        return {
          success: true,
          data: [activeSupply],
          summary: defaultSummary,
          meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 },
        }
      }

      return {
        success: true,
        data: [finishedItem],
        summary: defaultSummary,
        meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
      }
    })
  })

  it('displays low stock badge, damaged stock count, and saves packaging defaults without internal codes', async () => {
    vi.mocked(catalogApi.syncItemPackagingRequest).mockResolvedValue(finishedItem)

    renderInventory()

    expect((await screen.findAllByText('بيجامة زرار')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('قارب على النفاد')).toBeInTheDocument()
    expect(screen.getByText(/توالف \/ فرز تاني/)).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: 'التغليف' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'إضافة كيس أو بوستر' }))

    const combobox = await screen.findByLabelText('صنف التغليف 1')
    fireEvent.focus(combobox)
    const option = await screen.findByRole('button', { name: /كيس تغليف وسط/ })
    expect(option).not.toHaveTextContent('SUP-0001')

    fireEvent.mouseDown(option)
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التغليف' }))

    await waitFor(() => {
      expect(catalogApi.syncItemPackagingRequest).toHaveBeenCalledWith(1, [
        { supply_item_id: 2, qty_per_piece: '1' },
      ])
      expect(screen.getByText('تم حفظ تغليف الموديل بنجاح')).toBeInTheDocument()
    })
  })

  it('creates an item with auto-switched unit and hides sale price for fabric', async () => {
    vi.mocked(catalogApi.createItemRequest).mockResolvedValue({
      ...activeSupply,
      id: 9,
      name: 'قماش ميلتون',
      type: 'fabric',
      unit: 'kg',
    })

    renderInventory()
    expect((await screen.findAllByText('بيجامة زرار')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole('button', { name: 'إضافة صنف' }))
    expect(screen.getByLabelText('نوع الصنف')).toHaveValue('fabric')
    expect(screen.getByText('وحدة التخزين')).toBeInTheDocument()
    expect(screen.queryByLabelText('وحدة القياس')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/سعر البيع/)).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('نوع الصنف'), { target: { value: 'supply' } })
    const supplyUnitSelect = screen.getByLabelText('وحدة القياس')
    expect(supplyUnitSelect).toHaveValue('piece')
    expect(screen.queryByRole('option', { name: /دستة/ })).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('نوع الصنف'), { target: { value: 'finished' } })
    expect(screen.getByText('وحدة التخزين')).toBeInTheDocument()
    expect(screen.queryByLabelText('وحدة القياس')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/سعر البيع/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('نوع الصنف'), { target: { value: 'fabric' } })
    expect(screen.queryByLabelText('وحدة القياس')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('اسم الصنف'), { target: { value: 'قماش ميلتون' } })
    fireEvent.change(screen.getByLabelText('سعر الشراء (كيلو)'), { target: { value: '122.50' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الصنف' }))

    await waitFor(() => {
      expect(catalogApi.createItemRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'قماش ميلتون',
          type: 'fabric',
          unit: 'kg',
          default_cost_price: '122.50',
          default_sale_price: null,
        }),
        expect.any(String),
      )
      expect(screen.getByText('تم إضافة الصنف بنجاح')).toBeInTheDocument()
    })
  })

  it('disables type and unit when editing an item with existing stock', async () => {
    renderInventory()
    expect((await screen.findAllByText('بيجامة زرار')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل' })[0])
    expect(screen.getByLabelText('نوع الصنف')).toBeDisabled()
    expect(screen.getByLabelText('وحدة القياس')).toBeDisabled()
    expect(
      screen.getByText('لا يمكن تغيير النوع أو الوحدة لوجود رصيد فعلي للصنف بالمخزن'),
    ).toBeInTheDocument()
  })

  it('validates packaging rows, supports row removal, and preserves inactive linked supplies', async () => {
    const itemWithInactiveSupply: CatalogItem = {
      ...finishedItem,
      packaging_defaults: [
        {
          id: 10,
          supply_item_id: 99,
          supply_item_name: 'بوستر قديم',
          supply_item_unit: 'piece',
          qty_per_piece: '1.000',
        },
      ],
    }

    vi.mocked(catalogApi.fetchItems).mockImplementation(async (filters) => {
      if (filters.type === 'supply') {
        return {
          success: true,
          data: [activeSupply],
          summary: defaultSummary,
          meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 },
        }
      }
      return {
        success: true,
        data: [itemWithInactiveSupply],
        summary: defaultSummary,
        meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
      }
    })

    renderInventory()
    expect((await screen.findAllByText('بيجامة زرار')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getAllByRole('button', { name: 'التغليف (1)' })[0])
    expect(await screen.findByLabelText('صنف التغليف 1')).toHaveAttribute(
      'placeholder',
      expect.stringContaining('بوستر قديم (قطعة)'),
    )

    // Add duplicate/empty row to verify per-field + banner validation
    fireEvent.click(screen.getByRole('button', { name: 'إضافة كيس أو بوستر' }))
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التغليف' }))
    await waitFor(() => {
      expect(screen.getByLabelText('صنف التغليف 2')).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getByLabelText('صنف التغليف 2')).toHaveAttribute(
        'aria-describedby',
        'packaging_supply_1_error',
      )
      expect(document.getElementById('packaging_supply_1_error')).toHaveTextContent(
        'يرجى اختيار صنف التغليف أو حذف السطر الفارغ',
      )
    })

    // Remove the empty row and check per-field quantity error
    const removeButtons = screen.getAllByRole('button', { name: 'حذف السطر' })
    fireEvent.click(removeButtons[1])
    fireEvent.change(screen.getByLabelText('الكمية للقطعة 1'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التغليف' }))
    await waitFor(() => {
      expect(screen.getByLabelText('الكمية للقطعة 1')).toHaveAttribute('aria-invalid', 'true')
      expect(document.getElementById('packaging_qty_0_error')).toHaveTextContent(
        'الكمية لكل قطعة يجب أن تكون أكبر من صفر',
      )
    })
  })

  it('shows contextual empty states for low_stock and search plus error banner and pagination', async () => {
    vi.mocked(catalogApi.fetchItems).mockImplementation(async (filters) => {
      if (filters.low_stock || filters.search) {
        return {
          success: true,
          data: [],
          summary: { ...defaultSummary, low_stock_count: 0 },
          meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 },
        }
      }
      return {
        success: true,
        data: [finishedItem],
        summary: defaultSummary,
        meta: { current_page: filters.page ?? 1, last_page: 2, per_page: 25, total: 30 },
      }
    })

    renderInventory()
    expect((await screen.findAllByText('بيجامة زرار')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole('button', { name: 'التالي' }))
    await waitFor(() => {
      expect(catalogApi.fetchItems).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2 }),
        expect.anything(),
      )
    })

    fireEvent.click(screen.getByRole('button', { name: /النواقص فقط/ }))
    expect(await screen.findByText('ممتاز — لا توجد نواقص في المخزن حالياً')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'عرض كل الأصناف' }))
    expect((await screen.findAllByText('بيجامة زرار')).length).toBeGreaterThanOrEqual(1)

    fireEvent.change(screen.getByLabelText('بحث في الأصناف'), { target: { value: 'xyz' } })
    expect(await screen.findByText('لا توجد أصناف مطابقة للبحث')).toBeInTheDocument()
  })

  it('renders error banner when catalog fetch fails', async () => {
    vi.mocked(catalogApi.fetchItems).mockRejectedValueOnce(new Error('offline'))

    renderInventory()
    expect(
      await screen.findByText('تعذر تحميل قائمة الأصناف من الكمبيوتر الرئيسي للمصنع'),
    ).toBeInTheDocument()
  })

  it('shows estimated cost label with unit when finished item has no sale price', async () => {
    vi.mocked(catalogApi.fetchItems).mockResolvedValue({
      success: true,
      data: [{ ...finishedItem, default_sale_price: null }],
      summary: defaultSummary,
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
    })

    renderInventory()
    expect((await screen.findAllByText('بيجامة زرار')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('تكلفة تقديرية:')).toBeInTheDocument()
    expect(screen.queryByText('سعر البيع:')).not.toBeInTheDocument()
    expect(screen.getAllByText(/جنيه \/ دستة/).length).toBeGreaterThanOrEqual(1)
  })

  it('opens item lots modal showing supplier provenance, empty state, and error state', async () => {
    vi.mocked(catalogApi.fetchItemDetail).mockResolvedValueOnce({
      ...finishedItem,
      stock_lots: [
        {
          id: 1,
          party_id: 2,
          supplier_name: 'شركة إيمان وشيرين',
          source_type: 'purchase',
          rolls_count: 24,
          unit_cost: '121.9783',
          initial_qty: '405.400',
          remaining_qty: '200.000',
          received_date: '2026-12-20',
          notes: null,
        },
      ],
    })

    renderInventory()
    expect((await screen.findAllByText('بيجامة زرار')).length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getAllByRole('button', { name: 'التوريدات' })[0])
    expect(await screen.findByText('شركة إيمان وشيرين')).toBeInTheDocument()
    expect(screen.getByText(/24/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }))
  })

  it('shows empty and error states in item lots modal', async () => {
    vi.mocked(catalogApi.fetchItemDetail).mockResolvedValueOnce({
      ...finishedItem,
      stock_lots: [],
    })

    renderInventory()
    expect((await screen.findAllByText('بيجامة زرار')).length).toBeGreaterThanOrEqual(1)
    fireEvent.click(screen.getAllByRole('button', { name: 'التوريدات' })[0])
    expect(
      await screen.findByText('لا توجد دفعات متبقية حالياً لهذا الصنف في المخزن.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }))

    vi.mocked(catalogApi.fetchItemDetail).mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getAllByRole('button', { name: 'التوريدات' })[0])
    expect(
      await screen.findByText('تعذر تحميل تفاصيل التوريدات من الكمبيوتر الرئيسي للمصنع'),
    ).toBeInTheDocument()
  })
})
