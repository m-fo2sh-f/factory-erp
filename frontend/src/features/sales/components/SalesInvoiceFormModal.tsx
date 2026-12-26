import { Plus } from 'lucide-react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { SelectField } from '../../../shared/components/SelectField'
import { PartySearchSelect } from '../../parties/components/PartySearchSelect'
import { InvoiceChequeFields } from '../../payments/components/InvoiceChequeFields'
import { PAYMENT_METHOD_LABELS, type ImmediatePaymentMethod } from '../../purchases/types'
import { useSalesInvoiceForm } from '../hooks/useSalesInvoiceForm'
import type { SalesInvoice } from '../types'
import { SalesLineEditorRow } from './SalesLineEditorRow'
import { SalesTotalsSummary } from './SalesTotalsSummary'

const PAYMENT_OPTIONS = (Object.entries(PAYMENT_METHOD_LABELS) as [ImmediatePaymentMethod, string][]).map(
  ([value, label]) => ({ value, label }),
)

interface SalesInvoiceFormModalProps {
  copyFrom: SalesInvoice | null
  onClose: () => void
  onSaved: (invoice: SalesInvoice) => void
}

export function SalesInvoiceFormModal({ copyFrom, onClose, onSaved }: SalesInvoiceFormModalProps) {
  const vm = useSalesInvoiceForm(copyFrom, onSaved)

  return (
    <ModalDialog
      title="تسجيل فاتورة بيع لتاجر"
      description="اختر وضع الإدخال صراحةً (بالقطعة أو بالدستة) — في وضع الدستة يمكنك كتابة 7.5 = 90 قطعة مباشرة."
      maxWidthClass="max-w-3xl"
      hasUnsavedChanges={vm.hasUnsavedChanges}
      isSaving={vm.isSaving}
      onClose={onClose}
    >
      <form onSubmit={vm.handleSubmit} className="space-y-4">
        <fieldset disabled={vm.isSaving} className="space-y-4">
        {vm.formError ? <AlertBanner variant="error" message={vm.formError} /> : null}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <PartySearchSelect
            id="sales_trader"
            label="التاجر"
            partyType="trader"
            selectedId={vm.partyId}
            initialLabel={vm.partyLabel}
            disabled={vm.isSaving}
            error={vm.fieldErrors.party_id}
            onSelect={(nextId, party) => vm.selectTrader(nextId, party?.name ?? '')}
          />
          <TextInputField
            id="sales_date"
            label="تاريخ الفاتورة"
            type="date"
            dir="ltr"
            value={vm.invoiceDate}
            onChange={vm.setInvoiceDate}
            error={vm.fieldErrors.invoice_date}
          />
          <TextInputField
            id="sales_packages"
            label="عدد الطرود (اختياري)"
            inputMode="numeric"
            dir="auto"
            value={vm.packagesCount}
            onChange={vm.setPackagesCount}
            error={vm.fieldErrors.packages_count}
          />
        </div>

        <div className="space-y-2.5">
          {vm.lines.map((line, idx) => (
            <SalesLineEditorRow
              key={idx}
              idx={idx}
              line={line}
              canRemove={vm.lines.length > 1}
              disabled={vm.isSaving}
              errors={vm.fieldErrors}
              onSelectItem={(itemId, item) => vm.selectLineItem(idx, itemId, item)}
              onUpdate={(updater) => vm.updateLine(idx, updater)}
              onRemove={() => vm.removeLine(idx)}
            />
          ))}
          <button
            type="button"
            onClick={vm.addLine}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-semibold text-slate-700"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة موديل آخر</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
          <TextInputField
            id="sales_discount"
            label="خصم (جنيه - اختياري)"
            inputMode="decimal"
            dir="auto"
            value={vm.discount}
            onChange={vm.setDiscount}
            error={vm.fieldErrors.discount}
          />
          <TextInputField
            id="sales_paid"
            label="المدفوع الآن (جنيه)"
            inputMode="decimal"
            dir="auto"
            value={vm.paidAmount}
            onChange={vm.setPaidAmount}
            error={vm.fieldErrors.paid_amount}
          />
          {vm.hasPaid ? (
            <SelectField
              id="sales_pay_method"
              label="طريقة الدفع"
              value={vm.paymentMethod}
              onChange={(v) => vm.setPaymentMethod(v as ImmediatePaymentMethod)}
              options={PAYMENT_OPTIONS}
            />
          ) : null}
        </div>

        <InvoiceChequeFields
          idPrefix="sales"
          partyRole="trader"
          enabled={vm.hasCheque}
          onToggle={(next) => {
            vm.setHasCheque(next)
            if (!next) {
              vm.setChequeAmount('')
              vm.setChequeNumber('')
              vm.setChequeDueDate('')
            }
          }}
          amount={vm.chequeAmount}
          onAmountChange={vm.setChequeAmount}
          chequeNumber={vm.chequeNumber}
          onChequeNumberChange={vm.setChequeNumber}
          dueDate={vm.chequeDueDate}
          onDueDateChange={vm.setChequeDueDate}
          maxRemaining={vm.remainingAmount}
          errors={vm.fieldErrors}
          disabled={vm.isSaving}
        />

        <SalesTotalsSummary
          subtotal={vm.subtotal}
          totalAmount={vm.totalAmount}
          remainingAmount={vm.remainingAmount}
          hasCheque={vm.hasCheque}
          safeCheque={vm.safeCheque}
          remainingAfterCheque={vm.remainingAfterCheque}
        />

        <TextAreaField id="sales_notes" label="ملاحظات (اختياري)" value={vm.notes} onChange={vm.setNotes} />
        </fieldset>
        <ModalFormActions onCancel={onClose} isSaving={vm.isSaving} saveLabel="حفظ فاتورة البيع" />
      </form>
    </ModalDialog>
  )
}
