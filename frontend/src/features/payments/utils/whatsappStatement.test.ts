import { describe, expect, it } from 'vitest'
import {
  buildStatementFileName,
  buildWhatsAppCaption,
  buildWhatsAppUrl,
  formatEgyptianWhatsAppPhone,
} from './whatsappStatement'

describe('whatsappStatement utilities', () => {
  it('normalizes Egyptian phone numbers to international WhatsApp format', () => {
    expect(formatEgyptianWhatsAppPhone('01063993774')).toBe('201063993774')
    expect(formatEgyptianWhatsAppPhone('+20 10-6399-3774')).toBe('201063993774')
    expect(formatEgyptianWhatsAppPhone('00201006689007')).toBe('201006689007')
    expect(formatEgyptianWhatsAppPhone('1123456789')).toBe('201123456789')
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
    expect(caption).toContain('12,825.00')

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
