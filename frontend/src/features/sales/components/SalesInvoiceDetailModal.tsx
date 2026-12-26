import { Copy, Printer } from 'lucide-react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { compareDecimal } from '../../../shared/utils/decimalCalc'
import { formatQtyForUnit } from '../../../shared/utils/dozenDisplay'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { AttachmentsPanel } from '../../attachments/components/AttachmentsPanel'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import { getPartyBalanceDisplay } from '../../parties/utils/balanceDisplay'
import type { FactorySettings } from '../../settings/types'
import type { SalesInvoice } from '../types'
import { formatDozenPiecesLabel } from '../utils/dozenPieces'

interface SalesInvoiceDetailModalProps {
  invoice: SalesInvoice
  settings: FactorySettings | null
  confirmCancel: boolean
  cancelError: string | null
  isCancelling: boolean
  onToggleConfirmCancel: (open: boolean) => void
  onConfirmCancel: () => void
  onCopy: () => void
  onClose: () => void
}

export function SalesInvoiceDetailModal({
  invoice,
  settings,
  confirmCancel,
  cancelError,
  isCancelling,
  onToggleConfirmCancel,
  onConfirmCancel,
  onCopy,
  onClose,
}: SalesInvoiceDetailModalProps) {
  const after = getPartyBalanceDisplay('trader', invoice.total_with_previous)

  return (
    <ModalDialog
      title={`فاتورة بيع رقم ${invoice.invoice_number}`}
      description={`التاجر: ${invoice.trader_name} — التاريخ: ${formatArabicDate(invoice.invoice_date)}`}
      hideHeaderOnPrint
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Standalone A4 Print Letterhead */}
        <div className="print-only mb-3 flex items-start justify-between border-b-2 border-slate-900 pb-2 text-black" dir="rtl">
          <div>
            <h1 className="text-base font-bold">{settings?.factory_name || 'مصنع الطنطاوي'}</h1>
            {settings?.subtitle ? <p className="text-[10px] text-slate-700">{settings.subtitle}</p> : null}
            {settings?.phones || settings?.address ? (
              <p className="mt-0.5 text-[9px] text-slate-600">
                {[settings?.address, settings?.phones].filter(Boolean).join(' • ')}
              </p>
            ) : null}
          </div>
          <div className="text-left">
            <p className="text-sm font-bold">فاتورة بيع رقم {invoice.invoice_number}</p>
            <p className="text-[10px]">التاجر: {invoice.trader_name}</p>
            <p className="num-ltr text-[10px]">التاريخ: {formatArabicDate(invoice.invoice_date)}</p>
            {invoice.packages_count ? (
              <p className="text-[10px]">
                عدد الطرود: <span className="num-ltr font-bold">{invoice.packages_count}</span>
              </p>
            ) : null}
          </div>
        </div>

        {cancelError ? <AlertBanner variant="error" message={cancelError} /> : null}

        <div className="space-y-2 text-xs">
          {invoice.items.map((l) => (
            <div key={l.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="font-bold text-slate-900">
                  {l.item_name} {l.stock_bucket === 'damaged' ? '(فرز تاني)' : ''}
                </p>
                <p className="text-slate-600">
                  الكمية:{' '}
                  {l.item_unit
                    ? formatQtyForUnit(l.quantity, l.item_unit, ITEM_SHORT_UNIT_LABELS[l.item_unit], 12, true)
                    : formatQty(l.quantity)}
                  {l.item_unit === 'dozen' && formatDozenPiecesLabel(l.quantity) ? (
                    <span className="text-[11px] text-slate-500"> ({formatDozenPiecesLabel(l.quantity)})</span>
                  ) : null}{' '}
                  × <span className="num-ltr">{formatMoney(l.unit_price)}</span>
                </p>
              </div>
              <p className="font-bold text-slate-900">
                <span className="num-ltr">{formatMoney(l.subtotal)}</span> جنيه
              </p>
            </div>
          ))}
        </div>

        <div className="space-y-1 rounded-xl border border-slate-200 bg-white p-3.5 text-sm">
          {compareDecimal(invoice.discount, '0', 2) > 0 ? (
            <>
              <div className="flex justify-between text-xs text-slate-600">
                <span>الإجمالي قبل الخصم</span>
                <span><span className="num-ltr font-semibold">{formatMoney(invoice.subtotal)}</span> جنيه</span>
              </div>
              <div className="flex justify-between text-xs text-amber-800">
                <span>الخصم</span>
                <span>− <span className="num-ltr font-semibold">{formatMoney(invoice.discount)}</span> جنيه</span>
              </div>
            </>
          ) : null}
          <div className="flex justify-between">
            <span>صافي الفاتورة</span>
            <span><span className="num-ltr font-bold">{formatMoney(invoice.total_amount)}</span> جنيه</span>
          </div>
          <div className="flex justify-between text-emerald-800">
            <span>المدفوع</span>
            <span><span className="num-ltr font-semibold">{formatMoney(invoice.paid_amount)}</span> جنيه</span>
          </div>
          <div className="flex justify-between">
            <span>المتبقي</span>
            <span><span className="num-ltr font-bold">{formatMoney(invoice.remaining_amount)}</span> جنيه</span>
          </div>
          <div className="flex justify-between border-t border-slate-100 pt-1.5 text-xs text-slate-600">
            <span>الرصيد السابق</span>
            <span><span className="num-ltr">{formatMoney(invoice.previous_balance_snapshot)}</span> جنيه</span>
          </div>
          <div className="flex justify-between border-t border-slate-100 pt-1.5 font-bold text-[#1E3A5F]">
            <span>حساب التاجر بعد الفاتورة ({after.formalCaption})</span>
            <span><span className="num-ltr">{after.formattedAbs}</span> جنيه</span>
          </div>
        </div>

        {invoice.notes ? (
          <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">ملاحظات: {invoice.notes}</p>
        ) : null}

        <AttachmentsPanel attachableType="sales_invoice" attachableId={invoice.id} />

        {invoice.status === 'posted' && confirmCancel ? (
          <div className="print-hidden flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            <span>سيتم إلغاء الفاتورة وإرجاع البضاعة للمخزن وعكس حساب التاجر.</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onToggleConfirmCancel(false)}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-slate-700"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={isCancelling}
                onClick={onConfirmCancel}
                className="min-h-9 rounded-lg bg-red-700 px-3 font-semibold text-white disabled:opacity-60"
              >
                تأكيد الإلغاء
              </button>
            </div>
          </div>
        ) : null}

        <div className="print-hidden flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>طباعة A4</span>
            </button>
            <button
              type="button"
              onClick={onCopy}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>نسخ كفاتورة جديدة</span>
            </button>
            {invoice.status === 'posted' && !confirmCancel ? (
              <button
                type="button"
                onClick={() => onToggleConfirmCancel(true)}
                className="min-h-10 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                إلغاء الفاتورة
              </button>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-lg bg-[#1E3A5F] px-4 text-xs font-semibold text-white"
          >
            إغلاق
          </button>
        </div>
      </div>
    </ModalDialog>
  )
}
