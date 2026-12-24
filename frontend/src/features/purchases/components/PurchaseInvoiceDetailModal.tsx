import { Copy, Printer, ReceiptText } from 'lucide-react'
import { useState } from 'react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { compareDecimal } from '../../../shared/utils/decimalCalc'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { AttachmentsPanel } from '../../attachments/components/AttachmentsPanel'
import { useAuth } from '../../auth/hooks/useAuth'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import { PURCHASE_STATUS_LABELS, type PurchaseInvoice } from '../types'
import { CancelInvoiceConfirmPanel } from './CancelInvoiceConfirmPanel'
import { PurchaseInvoiceTotalsCard } from './PurchaseInvoiceTotalsCard'

interface PurchaseInvoiceDetailModalProps {
  invoice: PurchaseInvoice
  isCancelling: boolean
  cancelError: string | null
  onCancelInvoice: () => void
  onCopyReplacement: (invoice: PurchaseInvoice) => void
  onClose: () => void
}

export function PurchaseInvoiceDetailModal({
  invoice,
  isCancelling,
  cancelError,
  onCancelInvoice,
  onCopyReplacement,
  onClose,
}: PurchaseInvoiceDetailModalProps) {
  const { settings } = useAuth()
  const [confirmCancel, setConfirmCancel] = useState(false)
  const isPosted = invoice.status === 'posted'

  return (
    <ModalDialog
      title={`فاتورة شراء ${invoice.invoice_number}`}
      description={`المورد: ${invoice.supplier_name} — التاريخ: ${formatArabicDate(invoice.invoice_date)}`}
      onClose={onClose}
    >
      <div className="space-y-4">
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
            <p className="text-sm font-bold">فاتورة شراء رقم {invoice.invoice_number}</p>
            <p className="text-[10px]">المورد: {invoice.supplier_name}</p>
            <p className="num-ltr text-[10px]">التاريخ: {formatArabicDate(invoice.invoice_date)}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
              isPosted
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            <ReceiptText className="h-3.5 w-3.5" />
            <span>{PURCHASE_STATUS_LABELS[invoice.status]}</span>
          </span>
          {invoice.supplier_invoice_ref ? (
            <span className="text-xs text-slate-600">
              فاتورة المورد رقم: <strong className="num-ltr">{invoice.supplier_invoice_ref}</strong>
            </span>
          ) : null}
        </div>

        {cancelError ? <AlertBanner variant="error" message={cancelError} /> : null}

        <div className="space-y-2">
          {invoice.items.map((line) => {
            const hasTare = compareDecimal(line.tare_weight, '0', 3) > 0
            const showWeightBreakdown = line.item_type === 'fabric' || line.item_unit === 'kg' || hasTare
            const unitWord = ITEM_SHORT_UNIT_LABELS[line.item_unit]

            return (
              <div key={line.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">{line.item_name}</p>
                    <p className="mt-0.5 text-slate-600">
                      {line.rolls_count ? (
                        <>
                          <span className="num-ltr">{line.rolls_count}</span> توب •{' '}
                        </>
                      ) : null}
                      {showWeightBreakdown ? (
                        <>
                          القائم: <span className="num-ltr">{formatQty(line.gross_quantity)}</span>
                          {hasTare ? (
                            <>
                              {' '}
                              − الغلاف: <span className="num-ltr">{formatQty(line.tare_weight)}</span>
                            </>
                          ) : null}{' '}
                          = الصافي:{' '}
                          <strong className="num-ltr text-slate-900">{formatQty(line.quantity)}</strong>{' '}
                          {unitWord}
                        </>
                      ) : (
                        <>
                          الكمية:{' '}
                          <strong className="num-ltr text-slate-900">{formatQty(line.quantity)}</strong>{' '}
                          {unitWord}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="text-left">
                    <p className="font-bold text-slate-900">
                      <span className="num-ltr">{formatMoney(line.subtotal)}</span> جنيه
                    </p>
                    <p className="text-slate-500">
                      بسعر <span className="num-ltr">{formatMoney(line.unit_price)}</span>
                    </p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <PurchaseInvoiceTotalsCard invoice={invoice} />

        <AttachmentsPanel attachableType="purchase_invoice" attachableId={invoice.id} />

        {invoice.notes ? (
          <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">ملاحظات: {invoice.notes}</p>
        ) : null}

        {isPosted && confirmCancel ? (
          <CancelInvoiceConfirmPanel
            isCancelling={isCancelling}
            onBack={() => setConfirmCancel(false)}
            onConfirm={onCancelInvoice}
          />
        ) : null}

        <div className="print-hidden flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>طباعة A4</span>
            </button>
            <button
              type="button"
              onClick={() => onCopyReplacement(invoice)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>نسخ كفاتورة جديدة</span>
            </button>
            {isPosted && !confirmCancel ? (
              <button
                type="button"
                onClick={() => setConfirmCancel(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <span>إلغاء الفاتورة</span>
              </button>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4A]"
          >
            إغلاق
          </button>
        </div>
      </div>
    </ModalDialog>
  )
}
