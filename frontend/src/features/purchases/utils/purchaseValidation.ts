import { compareDecimal } from '../../../shared/utils/decimalCalc'
import { isNonNegativeMoney, isNonNegativeQty, isPositiveQty } from '../../../shared/utils/validation'
import type { PurchaseFormLine } from './purchaseCalculations'

interface PurchaseValidationInput {
  partyId: string
  invoiceDate: string
  lines: PurchaseFormLine[]
  discount: string
  safeDiscount: string
  subtotal: string
  totalAmount: string
  paidAmount: string
  safePaid: string
}

export function validatePurchaseInvoiceForm(input: PurchaseValidationInput): string | null {
  if (!input.partyId) {
    return 'يرجى اختيار المورد أولاً'
  }
  if (!input.invoiceDate) {
    return 'يرجى تحديد تاريخ الفاتورة'
  }

  for (const [idx, line] of input.lines.entries()) {
    const rowNum = idx + 1
    if (!line.item_id) {
      return `يرجى اختيار الصنف في السطر رقم ${rowNum}`
    }
    if (!isPositiveQty(line.gross_quantity)) {
      return `الوزن أو الكمية في السطر رقم ${rowNum} يجب أن يكون أكبر من صفر`
    }
    if (line.tare_weight.trim() !== '' && !isNonNegativeQty(line.tare_weight)) {
      return `خصم الغلاف في السطر رقم ${rowNum} غير صالح`
    }
    if (line.rolls_count.trim() !== '' && !/^[1-9]\d*$/.test(line.rolls_count.trim())) {
      return `عدد الأتواب في السطر رقم ${rowNum} يجب أن يكون رقماً صحيحاً موجباً`
    }
    const tare = line.tare_weight.trim() || '0'
    if (compareDecimal(tare, line.gross_quantity.trim(), 3) >= 0) {
      return `خصم الغلاف يجب أن يكون أقل من الوزن القائم في السطر رقم ${rowNum}`
    }
    if (line.unit_price.trim() === '') {
      return `يرجى إدخال سعر الوحدة في السطر رقم ${rowNum}`
    }
    if (!isNonNegativeMoney(line.unit_price)) {
      return `سعر الوحدة في السطر رقم ${rowNum} غير صالح`
    }
    if (line.custom_subtotal.trim() !== '' && !isNonNegativeMoney(line.custom_subtotal)) {
      return `الإجمالي اليدوي في السطر رقم ${rowNum} غير صالح`
    }
  }

  if (input.discount.trim() !== '' && !isNonNegativeMoney(input.discount)) {
    return 'قيمة الخصم غير صالحة'
  }
  if (compareDecimal(input.safeDiscount, input.subtotal, 2) > 0) {
    return 'الخصم لا يمكن أن يتجاوز إجمالي الفاتورة'
  }
  if (compareDecimal(input.totalAmount, '0', 2) <= 0) {
    return 'صافي الفاتورة يجب أن يكون أكبر من صفر'
  }
  if (input.paidAmount.trim() !== '' && !isNonNegativeMoney(input.paidAmount)) {
    return 'المبلغ المدفوع غير صالح'
  }
  if (compareDecimal(input.safePaid, input.totalAmount, 2) > 0) {
    return 'المبلغ المدفوع لا يمكن أن يزيد عن صافي الفاتورة'
  }

  return null
}
