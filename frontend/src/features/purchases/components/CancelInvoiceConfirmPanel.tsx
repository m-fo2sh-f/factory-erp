import { AlertTriangle } from 'lucide-react'

interface CancelInvoiceConfirmPanelProps {
  isCancelling: boolean
  onBack: () => void
  onConfirm: () => void
}

export function CancelInvoiceConfirmPanel({
  isCancelling,
  onBack,
  onConfirm,
}: CancelInvoiceConfirmPanelProps) {
  return (
    <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-3.5">
      <div className="flex items-start gap-2 text-xs text-red-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          سيتم إلغاء الفاتورة وعكس كمياتها من المخزن وعكس أثرها وأثر أي دفعة مرتبطة بها على حساب
          المورد. هل تريد المتابعة؟
        </p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
        >
          تراجع
        </button>
        <button
          type="button"
          disabled={isCancelling}
          onClick={onConfirm}
          className="min-h-10 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
        >
          {isCancelling ? 'جاري الإلغاء...' : 'تأكيد إلغاء الفاتورة'}
        </button>
      </div>
    </div>
  )
}
