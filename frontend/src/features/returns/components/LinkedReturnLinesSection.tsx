import { Plus, Trash2 } from 'lucide-react'
import { TextInputField } from '../../../shared/components/FormField'
import { SelectField } from '../../../shared/components/SelectField'
import { formatArabicDate, formatMoney, formatQty } from '../../../shared/utils/formatters'
import { ITEM_SHORT_UNIT_LABELS } from '../../catalog/types'
import type { ReturnType, ReturnableInvoice } from '../types'

export interface LinkedLineDraft {
  source_line_id: string
  item_id: string
  quantity: string
  condition: 'good' | 'damaged'
}

interface LinkedReturnLinesSectionProps {
  tab: ReturnType
  partyId: string
  isLoading: boolean
  isError: boolean
  onRetry: () => void
  invoiceSearch: string
  debouncedInvSearch: string
  onInvoiceSearchChange: (val: string) => void
  hasMoreInvoices: boolean
  returnableInvoices: ReturnableInvoice[]
  originalInvoiceId: string
  onSelectInvoice: (invId: string) => void
  selectedInvoice: ReturnableInvoice | null
  linkedLines: LinkedLineDraft[]
  onChangeLines: React.Dispatch<React.SetStateAction<LinkedLineDraft[]>>
  fieldErrors: Record<string, string>
  disabled?: boolean
}

export function LinkedReturnLinesSection({
  tab,
  partyId,
  isLoading,
  isError,
  onRetry,
  invoiceSearch,
  debouncedInvSearch,
  onInvoiceSearchChange,
  hasMoreInvoices,
  returnableInvoices,
  originalInvoiceId,
  onSelectInvoice,
  selectedInvoice,
  linkedLines,
  onChangeLines,
  fieldErrors,
  disabled = false,
}: LinkedReturnLinesSectionProps) {
  if (!partyId) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600">
        اختر {tab === 'sales_return' ? 'التاجر' : 'المورد'} أولاً لعرض فواتيره القابلة للإرجاع.
      </p>
    )
  }

  if (isError) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
        <span>تعذر تحميل الفواتير القابلة للإرجاع — تحقق من الاتصال بالخادم.</span>
        <button
          type="button"
          onClick={onRetry}
          className="rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800"
        >
          إعادة المحاولة
        </button>
      </div>
    )
  }

  if (isLoading) {
    return <p className="text-xs text-slate-500">جاري جلب الفواتير القابلة للإرجاع...</p>
  }

  if (returnableInvoices.length === 0 && !debouncedInvSearch) {
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        لا توجد فواتير معتمدة بها كميات متبقية قابلة للإرجاع لهذا الطرف.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <TextInputField
        id="ret_inv_search"
        label="ابحث برقم الفاتورة الأصلية (إن كانت كثيرة)"
        compact
        value={invoiceSearch}
        onChange={onInvoiceSearchChange}
        placeholder="مثال: 000012"
      />
      {hasMoreInvoices ? (
        <p className="text-[11px] text-amber-800">
          يُعرض أحدث 100 فاتورة — استخدم البحث أعلاه للوصول لباقي الفواتير.
        </p>
      ) : null}
      <SelectField
        id="ret_original_inv"
        label="الفاتورة الأصلية"
        disabled={disabled}
        value={originalInvoiceId}
        error={fieldErrors.original_invoice_id}
        onChange={onSelectInvoice}
        options={[
          { value: '', label: 'اختر الفاتورة الأصلية...' },
          ...returnableInvoices.map((inv) => ({
            value: String(inv.id),
            label: `فاتورة ${inv.invoice_number} — ${formatArabicDate(inv.invoice_date)} (${formatMoney(inv.total_amount)} ج)`,
          })),
        ]}
      />

      {selectedInvoice ? (
        <div className="space-y-2">
          {linkedLines.map((line, idx) => {
            const srcLine = selectedInvoice.lines.find((sl) => String(sl.line_id) === line.source_line_id)
            const lineErr =
              fieldErrors[`items.${idx}.sales_invoice_item_id`] ??
              fieldErrors[`items.${idx}.purchase_invoice_item_id`] ??
              fieldErrors[`items.${idx}.item_id`]
            return (
              <div key={idx} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <SelectField
                      id={`ret_src_line_${idx}`}
                      label={`بند الفاتورة #${idx + 1}`}
                      compact
                      disabled={disabled}
                      value={line.source_line_id}
                      error={lineErr}
                      onChange={(val) => {
                        const matched = selectedInvoice.lines.find((sl) => String(sl.line_id) === val)
                        onChangeLines((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? { ...r, source_line_id: val, item_id: matched ? String(matched.item_id) : '' }
                              : r,
                          ),
                        )
                      }}
                      options={[
                        { value: '', label: 'اختر البند...' },
                        ...selectedInvoice.lines.map((sl) => ({
                          value: String(sl.line_id),
                          label: `${sl.item_name} — متبقي للإرجاع: ${formatQty(sl.returnable_qty)} ${ITEM_SHORT_UNIT_LABELS[sl.item_unit]} (${formatMoney(sl.net_unit_price)} ج)`,
                        })),
                      ]}
                    />
                  </div>
                  <TextInputField
                    id={`ret_qty_${idx}`}
                    label="الكمية المرتجعة"
                    compact
                    inputMode="decimal"
                    dir="auto"
                    value={line.quantity}
                    error={fieldErrors[`items.${idx}.quantity`]}
                    onChange={(v) =>
                      onChangeLines((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: v } : r)))
                    }
                  />
                </div>

                {srcLine ? (
                  <p className="text-[11px] text-slate-600">
                    الأصلي: <strong className="num-ltr">{formatQty(srcLine.original_qty)}</strong> • مرتجع سابق:{' '}
                    <strong className="num-ltr">{formatQty(srcLine.returned_qty)}</strong> • المتاح:{' '}
                    <strong className="num-ltr text-[#1E3A5F]">{formatQty(srcLine.returnable_qty)}</strong>{' '}
                    {ITEM_SHORT_UNIT_LABELS[srcLine.item_unit]} • السعر الصافي:{' '}
                    <strong className="num-ltr">{formatMoney(srcLine.net_unit_price)}</strong> ج
                    {srcLine.lot_id ? ` • دفعة المورد #${srcLine.lot_id}` : ''}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {tab === 'sales_return' ? (
                    <div className="w-full sm:w-72">
                      <SelectField
                        id={`ret_cond_${idx}`}
                        label="حالة البضاعة الراجعة"
                        compact
                        disabled={disabled}
                        value={line.condition}
                        error={fieldErrors[`items.${idx}.condition`]}
                        onChange={(v) =>
                          onChangeLines((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, condition: v as 'good' | 'damaged' } : r)),
                          )
                        }
                        options={[
                          { value: 'good', label: 'سليم (يرجع للمخزن ويعكس التكلفة)' },
                          { value: 'damaged', label: 'تالف / فرز تاني (يُفصل عن السليم)' },
                        ]}
                      />
                    </div>
                  ) : (
                    <span />
                  )}
                  {linkedLines.length > 1 ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onChangeLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-red-700 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>حذف البند</span>
                    </button>
                  ) : null}
                </div>
              </div>
            )
          })}

          <button
            type="button"
            disabled={disabled}
            onClick={() =>
              onChangeLines((prev) => [...prev, { source_line_id: '', item_id: '', quantity: '', condition: 'good' }])
            }
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة بند آخر من نفس الفاتورة</span>
          </button>
        </div>
      ) : null}
    </div>
  )
}
