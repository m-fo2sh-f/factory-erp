import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'
import type { PartyItem } from '../../parties/types'
import { getPartyBalanceDisplay } from '../../parties/utils/balanceDisplay'
import type { FactorySettings } from '../../settings/types'
import {
  LEDGER_LINES_SEPARATOR,
  formatLedgerDescription,
  formatLedgerEntryLine,
  formatLedgerPaymentHint,
  type LedgerResponse,
} from './ledgerFormat'
import { formatStatementPeriodLabel } from './whatsappStatement'

interface RenderOptions {
  party: PartyItem
  ledger: LedgerResponse
  settings: FactorySettings | null
  from: string
  to: string
  printDate: string
}

interface MeasuredRow {
  dateText: string
  titleText: string
  detailLines: string[]
  additionText: string
  deductionText: string
  balanceText: string
  height: number
}

const FONT_FAMILY = '"Cairo", "Tahoma", "Segoe UI", sans-serif'
const CANVAS_WIDTH = 1240
const MAX_A4_HEIGHT = 1754 // Standard A4 ratio at 150 DPI — stays crisp on WhatsApp
const PADDING_X = 44
const PADDING_TOP = 38
const PADDING_BOTTOM = 36
const CONTENT_WIDTH = CANVAS_WIDTH - PADDING_X * 2

const FIRST_HEADER_H = 132
const CONTINUATION_HEADER_H = 54
const SUMMARY_H = 142
const TABLE_HEADER_H = 44
const EMPTY_ROW_H = 74
const FOOTER_H = 48
const GAP_AFTER_HEADER = 20
const GAP_AFTER_SUMMARY = 20
const GAP_BEFORE_FOOTER = 18

// Right-to-left column widths summing to CONTENT_WIDTH (1152px)
const COL_DATE = 132
const COL_ADD = 136
const COL_DED = 136
const COL_BAL = 152
const COL_DESC = CONTENT_WIDTH - COL_DATE - COL_ADD - COL_DED - COL_BAL

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const clean = text.trim()
  if (!clean) return []
  const words = clean.split(/\s+/)
  const lines: string[] = []
  let current = ''

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate
    } else {
      if (current) lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function paginateRows(rows: MeasuredRow[]): MeasuredRow[][] {
  if (rows.length === 0) {
    return [[]]
  }

  const firstPageBodyMax =
    MAX_A4_HEIGHT -
    (PADDING_TOP +
      FIRST_HEADER_H +
      GAP_AFTER_HEADER +
      SUMMARY_H +
      GAP_AFTER_SUMMARY +
      TABLE_HEADER_H +
      GAP_BEFORE_FOOTER +
      FOOTER_H +
      PADDING_BOTTOM)

  const contPageBodyMax =
    MAX_A4_HEIGHT -
    (PADDING_TOP +
      CONTINUATION_HEADER_H +
      GAP_AFTER_HEADER +
      TABLE_HEADER_H +
      GAP_BEFORE_FOOTER +
      FOOTER_H +
      PADDING_BOTTOM)

  const pages: MeasuredRow[][] = []
  let current: MeasuredRow[] = []
  let usedHeight = 0
  let maxHeight = firstPageBodyMax

  for (const row of rows) {
    if (current.length > 0 && usedHeight + row.height > maxHeight) {
      pages.push(current)
      current = [row]
      usedHeight = row.height
      maxHeight = contPageBodyMax
    } else {
      current.push(row)
      usedHeight += row.height
    }
  }

  if (current.length > 0) {
    pages.push(current)
  }

  return pages
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob)
      } else {
        reject(new Error('تعذر تحويل كشف الحساب إلى صورة PNG'))
      }
    }, 'image/png')
  })
}

export async function renderLedgerStatementImages(options: RenderOptions): Promise<Blob[]> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready
    } catch {
      // Proceed even if font readiness promise rejects in older browsers.
    }
  }

  const { party, ledger, settings, from, to, printDate } = options
  const partyRole = party.type === 'trader' ? 'تاجر' : 'مورد'
  const factoryName = settings?.factory_name || 'مصنع الطنطاوي'
  const phone = ledger.party.phone || party.phone
  const periodLabel = formatStatementPeriodLabel(from, to)
  const balance = getPartyBalanceDisplay(party.type, ledger.closing_balance)

  // Pass 1: measure wrapped row heights
  const measureCanvas = document.createElement('canvas')
  const mCtx = measureCanvas.getContext('2d')
  if (!mCtx) {
    throw new Error('تعذر إنشاء صورة كشف الحساب على هذا المتصفح')
  }
  mCtx.direction = 'rtl'

  const measuredRows: MeasuredRow[] = ledger.entries.map((row) => {
    const paymentHint = formatLedgerPaymentHint(row.payment_meta)
    const cleanDesc = formatLedgerDescription(row.description, row.reference_number)
    const refPart = row.reference_number ? ` #${row.reference_number}` : ''
    const hintPart = paymentHint ? ` (${paymentHint})` : ''
    const titleText = `${cleanDesc}${refPart}${hintPart}`

    mCtx.font = `700 18px ${FONT_FAMILY}`
    const titleLines = wrapText(mCtx, titleText, COL_DESC - 28)

    mCtx.font = `500 16px ${FONT_FAMILY}`
    const itemsText =
      row.lines.length > 0 ? row.lines.map(formatLedgerEntryLine).join(LEDGER_LINES_SEPARATOR) : ''
    const itemLines = itemsText ? wrapText(mCtx, itemsText, COL_DESC - 28) : []

    const combinedDetailLines = [...titleLines.slice(1), ...itemLines]
    const height = Math.max(48, 16 + 26 + combinedDetailLines.length * 24 + 12)

    return {
      dateText: formatArabicDate(row.transaction_date),
      titleText: titleLines[0] ?? titleText,
      detailLines: combinedDetailLines,
      additionText: Number(row.addition) > 0 ? formatMoney(row.addition) : '—',
      deductionText: Number(row.deduction) > 0 ? formatMoney(row.deduction) : '—',
      balanceText: formatMoney(row.balance_after),
      height,
    }
  })

  const pages = paginateRows(measuredRows)
  const totalPages = pages.length
  const rightX = CANVAS_WIDTH - PADDING_X
  const leftX = PADDING_X
  const colDateR = rightX
  const colDescR = colDateR - COL_DATE
  const colAddR = colDescR - COL_DESC
  const colDedR = colAddR - COL_ADD
  const colBalR = colDedR - COL_DED

  const blobs: Blob[] = []

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx += 1) {
    const pageRows = pages[pageIdx] ?? []
    const isFirstPage = pageIdx === 0
    const bodyRowsH =
      pageRows.length > 0 ? pageRows.reduce((sum, r) => sum + r.height, 0) : EMPTY_ROW_H

    const chromeH = isFirstPage
      ? FIRST_HEADER_H + GAP_AFTER_HEADER + SUMMARY_H + GAP_AFTER_SUMMARY
      : CONTINUATION_HEADER_H + GAP_AFTER_HEADER

    const canvasHeight =
      PADDING_TOP + chromeH + TABLE_HEADER_H + bodyRowsH + GAP_BEFORE_FOOTER + FOOTER_H + PADDING_BOTTOM

    const canvas = document.createElement('canvas')
    canvas.width = CANVAS_WIDTH
    canvas.height = canvasHeight

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('تعذر إنشاء صورة كشف الحساب على هذا المتصفح')
    }

    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, CANVAS_WIDTH, canvasHeight)

    ctx.strokeStyle = '#CBD5E1'
    ctx.lineWidth = 2
    ctx.strokeRect(16, 16, CANVAS_WIDTH - 32, canvasHeight - 32)

    ctx.direction = 'rtl'
    ctx.textBaseline = 'top'

    let y = PADDING_TOP

    if (isFirstPage) {
      ctx.fillStyle = '#0F172A'
      ctx.textAlign = 'right'
      ctx.font = `700 30px ${FONT_FAMILY}`
      ctx.fillText(factoryName, rightX, y + 4)

      let rightLineY = y + 44
      if (settings?.subtitle) {
        ctx.fillStyle = '#475569'
        ctx.font = `500 18px ${FONT_FAMILY}`
        ctx.fillText(settings.subtitle, rightX, rightLineY)
        rightLineY += 26
      }

      if (settings?.management_line) {
        ctx.fillStyle = '#1E293B'
        ctx.font = `600 17px ${FONT_FAMILY}`
        ctx.fillText(settings.management_line, rightX, rightLineY)
        rightLineY += 25
      }

      const contactLine = [settings?.address, settings?.phones].filter(Boolean).join(' • ')
      if (contactLine) {
        ctx.fillStyle = '#64748B'
        ctx.font = `400 15px ${FONT_FAMILY}`
        ctx.fillText(contactLine, rightX, rightLineY + 2)
      }

      ctx.textAlign = 'left'
      ctx.fillStyle = '#1E3A5F'
      ctx.font = `700 26px ${FONT_FAMILY}`
      ctx.fillText(`كشف حساب ${partyRole}`, leftX, y + 6)

      ctx.fillStyle = '#334155'
      ctx.font = `600 17px ${FONT_FAMILY}`
      ctx.fillText(`الفترة: ${periodLabel}`, leftX, y + 44)

      ctx.fillStyle = '#64748B'
      ctx.font = `400 15px ${FONT_FAMILY}`
      ctx.fillText(`تاريخ الإصدار: ${formatArabicDate(printDate)}`, leftX, y + 72)

      y += FIRST_HEADER_H - 4
      ctx.strokeStyle = '#1E3A5F'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(leftX, y)
      ctx.lineTo(rightX, y)
      ctx.stroke()

      y += GAP_AFTER_HEADER + 4

      // Two-row clean summary box (zero overlap, zero علينا/ليه confusion)
      drawRoundedRect(ctx, leftX, y, CONTENT_WIDTH, SUMMARY_H, 10)
      ctx.fillStyle = '#F8FAFC'
      ctx.fill()
      ctx.strokeStyle = '#CBD5E1'
      ctx.lineWidth = 1.5
      ctx.stroke()

      const partyRowH = 48
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(leftX + 1, y + 1, CONTENT_WIDTH - 2, partyRowH)
      ctx.strokeStyle = '#CBD5E1'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(leftX, y + partyRowH)
      ctx.lineTo(rightX, y + partyRowH)
      ctx.stroke()

      ctx.textAlign = 'right'
      ctx.fillStyle = '#0F172A'
      ctx.font = `700 21px ${FONT_FAMILY}`
      ctx.fillText(`اسم ${partyRole}: ${party.name}`, rightX - 18, y + 12)

      if (phone) {
        ctx.textAlign = 'left'
        ctx.direction = 'ltr'
        ctx.fillStyle = '#475569'
        ctx.font = `600 17px ${FONT_FAMILY}`
        ctx.fillText(phone, leftX + 18, y + 14)
        ctx.direction = 'rtl'
      }

      const boxY = y + partyRowH
      const boxH = SUMMARY_H - partyRowH
      const boxW = CONTENT_WIDTH / 4
      const summaryCells = [
        { label: 'إجمالي الحساب', value: `${balance.formattedAbs}`, sub: balance.formalCaption, color: '#0F172A', bg: '#EFF6FF' },
        { label: 'إجمالي المدفوعات والتنزيلات', value: formatMoney(ledger.total_deductions), sub: '', color: '#065F46', bg: '' },
        { label: 'إجمالي الإضافات', value: formatMoney(ledger.total_additions), sub: '', color: '#0F172A', bg: '' },
        { label: 'رصيد سابق', value: getPartyBalanceDisplay(party.type, ledger.opening_balance).formattedAbs, sub: getPartyBalanceDisplay(party.type, ledger.opening_balance).caption, color: '#334155', bg: '' },
      ]

      summaryCells.forEach((cell, idx) => {
        const cx = leftX + idx * boxW
        if (cell.bg) {
          ctx.fillStyle = cell.bg
          ctx.fillRect(cx + 1, boxY + 1, boxW - 2, boxH - 2)
        }
        if (idx > 0) {
          ctx.strokeStyle = '#CBD5E1'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(cx, boxY)
          ctx.lineTo(cx, y + SUMMARY_H)
          ctx.stroke()
        }

        ctx.textAlign = 'center'
        ctx.fillStyle = idx === 0 ? '#1E3A5F' : '#475569'
        ctx.font = `${idx === 0 ? '700' : '600'} 15px ${FONT_FAMILY}`
        ctx.fillText(cell.label, cx + boxW / 2, boxY + 14)

        ctx.fillStyle = cell.color
        ctx.font = `700 ${idx === 0 ? '24' : '21'}px ${FONT_FAMILY}`
        ctx.direction = 'ltr'
        ctx.fillText(cell.value, cx + boxW / 2, boxY + 42)
        ctx.direction = 'rtl'

        if (cell.sub) {
          ctx.fillStyle = '#475569'
          ctx.font = `600 13px ${FONT_FAMILY}`
          ctx.fillText(cell.sub, cx + boxW / 2, boxY + 70)
        }
      })

      y += SUMMARY_H + GAP_AFTER_SUMMARY
    } else {
      // Compact continuation header
      ctx.textAlign = 'right'
      ctx.fillStyle = '#0F172A'
      ctx.font = `700 20px ${FONT_FAMILY}`
      ctx.fillText(`${factoryName} — كشف حساب ${party.name} (تابع)`, rightX, y + 10)

      ctx.textAlign = 'left'
      ctx.fillStyle = '#475569'
      ctx.font = `600 16px ${FONT_FAMILY}`
      ctx.fillText(`الفترة: ${periodLabel}  •  صفحة ${pageIdx + 1} من ${totalPages}`, leftX, y + 12)

      y += CONTINUATION_HEADER_H - 4
      ctx.strokeStyle = '#1E3A5F'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(leftX, y)
      ctx.lineTo(rightX, y)
      ctx.stroke()

      y += GAP_AFTER_HEADER + 4
    }

    // Table header
    ctx.fillStyle = '#1E3A5F'
    ctx.fillRect(leftX, y, CONTENT_WIDTH, TABLE_HEADER_H)

    ctx.fillStyle = '#FFFFFF'
    ctx.font = `700 16px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.fillText('التاريخ', colDateR - COL_DATE / 2, y + 11)
    ctx.fillText('إضافة', colAddR - COL_ADD / 2, y + 11)
    ctx.fillText('تنزيل', colDedR - COL_DED / 2, y + 11)
    ctx.fillText('الرصيد', colBalR - COL_BAL / 2, y + 11)
    ctx.textAlign = 'right'
    ctx.fillText('البيان والتفاصيل (الأصناف والكميات / الدفعات)', colDescR - 14, y + 11)

    y += TABLE_HEADER_H

    if (pageRows.length === 0) {
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(leftX, y, CONTENT_WIDTH, EMPTY_ROW_H)
      ctx.strokeStyle = '#CBD5E1'
      ctx.lineWidth = 1
      ctx.strokeRect(leftX, y, CONTENT_WIDTH, EMPTY_ROW_H)
      ctx.fillStyle = '#64748B'
      ctx.textAlign = 'center'
      ctx.font = `500 18px ${FONT_FAMILY}`
      ctx.fillText('لا توجد حركات مسجلة في هذه الفترة.', CANVAS_WIDTH / 2, y + 26)
      y += EMPTY_ROW_H
    } else {
      pageRows.forEach((row, idx) => {
        ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'
        ctx.fillRect(leftX, y, CONTENT_WIDTH, row.height)

        ctx.strokeStyle = '#CBD5E1'
        ctx.lineWidth = 1
        ctx.strokeRect(leftX, y, CONTENT_WIDTH, row.height)

        for (const dividerX of [colDescR, colAddR, colDedR, colBalR]) {
          ctx.beginPath()
          ctx.moveTo(dividerX, y)
          ctx.lineTo(dividerX, y + row.height)
          ctx.stroke()
        }

        ctx.textAlign = 'center'
        ctx.fillStyle = '#334155'
        ctx.font = `600 15px ${FONT_FAMILY}`
        ctx.direction = 'ltr'
        ctx.fillText(row.dateText, colDateR - COL_DATE / 2, y + 16)
        ctx.direction = 'rtl'

        ctx.textAlign = 'right'
        ctx.fillStyle = '#0F172A'
        ctx.font = `700 17px ${FONT_FAMILY}`
        ctx.fillText(row.titleText, colDescR - 14, y + 14)

        ctx.fillStyle = '#334155'
        ctx.font = `500 15px ${FONT_FAMILY}`
        row.detailLines.forEach((line, lineIdx) => {
          ctx.fillText(line, colDescR - 14, y + 40 + lineIdx * 24)
        })

        ctx.textAlign = 'center'
        ctx.direction = 'ltr'

        ctx.fillStyle = '#0F172A'
        ctx.font = `600 16px ${FONT_FAMILY}`
        ctx.fillText(row.additionText, colAddR - COL_ADD / 2, y + 16)

        ctx.fillStyle = '#065F46'
        ctx.fillText(row.deductionText, colDedR - COL_DED / 2, y + 16)

        ctx.fillStyle = '#1E3A5F'
        ctx.font = `700 17px ${FONT_FAMILY}`
        ctx.fillText(row.balanceText, colBalR - COL_BAL / 2, y + 16)

        ctx.direction = 'rtl'
        y += row.height
      })
    }

    y += GAP_BEFORE_FOOTER

    ctx.strokeStyle = '#CBD5E1'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(leftX, y)
    ctx.lineTo(rightX, y)
    ctx.stroke()

    ctx.textAlign = 'right'
    ctx.fillStyle = '#475569'
    ctx.font = `500 15px ${FONT_FAMILY}`
    ctx.fillText(
      `عدد الحركات الإجمالي: ${ledger.entries.length}  •  الترتيب: من الأحدث للأقدم`,
      rightX,
      y + 14,
    )

    ctx.textAlign = 'left'
    ctx.fillStyle = '#334155'
    ctx.font = `600 15px ${FONT_FAMILY}`
    ctx.fillText(
      totalPages > 1 ? `صفحة ${pageIdx + 1} من ${totalPages}` : 'شكراً لتعاملكم معنا',
      leftX,
      y + 14,
    )

    blobs.push(await canvasToPngBlob(canvas))
  }

  return blobs
}
