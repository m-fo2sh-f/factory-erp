import { describe, expect, it } from 'vitest'
import { formatLedgerDescription, formatLedgerEntryLine } from './ledgerFormat'
import {
  buildStatementFileName,
  buildWhatsAppCaption,
  buildWhatsAppUrl,
  formatEgyptianWhatsAppPhone,
} from './whatsappStatement'

describe('whatsappStatement utilities', () => {
  it('normalizes Egyptian phone numbers to international WhatsApp format', () => {
    expect(formatEgyptianWhatsAppPhone('01063993774')).toBe('201063993774')
    expect(formatEgyptianWhatsAppPhone('٠١٠١٢٣٤٥٦٧٨')).toBe('201012345678')
    expect(formatEgyptianWhatsAppPhone('+20 10-6399-3774')).toBe('201063993774')
    expect(formatEgyptianWhatsAppPhone('+20 010 1234 5678')).toBe('201012345678')
    expect(formatEgyptianWhatsAppPhone('00201006689007')).toBe('201006689007')
    expect(formatEgyptianWhatsAppPhone('1123456789')).toBe('201123456789')
    expect(formatEgyptianWhatsAppPhone('02-12345678')).toBeNull()
    expect(formatEgyptianWhatsAppPhone('')).toBeNull()
    expect(formatEgyptianWhatsAppPhone('12345')).toBeNull()
  })

  it('builds Arabic caption and WhatsApp link with selected date period', () => {
    const caption = buildWhatsAppCaption(
      {
        id: 1,
        name: 'الحاج شعبان',
        phone: '01006689007',
        address: null,
        type: 'trader',
        supplier_category: null,
        opening_balance: '0.00',
        current_balance: '12825.00',
        notes: null,
        is_active: true,
      },
      {
        party: { id: 1, name: 'الحاج شعبان', phone: '01006689007', type: 'trader', current_balance: '12825.00' },
        from: '2026-12-01',
        to: '2026-12-20',
        opening_balance: '0.00',
        total_additions: '12825.00',
        total_deductions: '0.00',
        closing_balance: '12825.00',
        entries: [],
      },
      {
        id: 1,
        factory_name: 'مصنع الطنطاوي 1',
        subtitle: null,
        phones: null,
        address: null,
        invoice_footer_notes: null,
      },
      '2026-12-01',
      '2026-12-20',
    )

    expect(caption).toContain('الحاج شعبان')
    expect(caption).toContain('مصنع الطنطاوي 1')
    expect(caption).toContain('01/12/2026')
    expect(caption).toContain('20/12/2026')
    expect(caption).toContain('المستحق للمصنع')
    expect(caption).toContain('\u206612,825.00\u2069')
    expect(caption).not.toContain('عليه')
    expect(caption).not.toContain('علينا')
    expect(caption).not.toContain('ليه')

    const creditCaption = buildWhatsAppCaption(
      {
        id: 2,
        name: 'الحاج محمود',
        phone: '01006689007',
        address: null,
        type: 'trader',
        supplier_category: null,
        opening_balance: '0.00',
        current_balance: '-5000.00',
        notes: null,
        is_active: true,
      },
      {
        party: { id: 2, name: 'الحاج محمود', phone: '01006689007', type: 'trader', current_balance: '-5000.00' },
        from: '',
        to: '',
        opening_balance: '0.00',
        total_additions: '0.00',
        total_deductions: '5000.00',
        closing_balance: '-5000.00',
        entries: [],
      },
      null,
      '',
      '',
    )
    expect(creditCaption).toContain('رصيد دائن للتاجر')
    expect(creditCaption).toContain('\u20665,000.00\u2069')

    expect(formatLedgerDescription('فاتورة شراء PINV-000002', 'PINV-000002')).toBe('فاتورة شراء')
    expect(
      formatLedgerEntryLine({
        item_name: 'بيجامة زرار',
        unit: 'dozen',
        quantity: '7.500',
        unit_price: '1710.00',
        subtotal: '12825.00',
        rolls_count: null,
        condition: null,
      }),
    ).toBe('بيجامة زرار: 7 دستة و6 قطعة × 1,710.00 = 12,825.00')
    expect(
      formatLedgerEntryLine({
        item_name: 'بيجامة زرار',
        unit: 'piece',
        quantity: '96.000',
        unit_price: '143.33',
        price_mode: 'dozen',
        quoted_price: '1720.00',
        subtotal: '13760.00',
        rolls_count: null,
        condition: null,
      }),
    ).toBe('بيجامة زرار: 96 قطعة × 1,720.00/دستة = 13,760.00')

    const url = buildWhatsAppUrl('201006689007', caption)
    expect(url.startsWith('https://wa.me/201006689007?text=')).toBe(true)
    expect(buildStatementFileName('الحاج شعبان', '2026-12-01', '2026-12-20')).toBe(
      'كشف-حساب-الحاج-شعبان_2026-12-01_2026-12-20.png',
    )
    expect(buildStatementFileName('الحاج شعبان', '2026-12-01', '2026-12-20', 2, 3)).toBe(
      'كشف-حساب-الحاج-شعبان_2026-12-01_2026-12-20_p2-of-3.png',
    )
  })
})
