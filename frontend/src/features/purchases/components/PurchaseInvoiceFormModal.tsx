import { Plus } from 'lucide-react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { SelectField } from '../../../shared/components/SelectField'
import { compareDecimal } from '../../../shared/utils/decimalCalc'
import { formatMoney } from '../../../shared/utils/formatters'
import { PartySearchSelect } from '../../parties/components/PartySearchSelect'
import { InvoiceChequeFields } from '../../payments/components/InvoiceChequeFields'
import { usePurchaseInvoiceForm } from '../hooks/usePurchaseInvoiceForm'
import {
  PAYMENT_METHOD_LABELS,
  type ImmediatePaymentMethod,
  type PurchaseInvoice,
} from '../types'
import { PurchaseLineEditor } from './PurchaseLineEditor'

interface PurchaseInvoiceFormModalProps {
  copyFrom: PurchaseInvoice | null
  onClose: () => void
  onSaved: (invoice: PurchaseInvoice) => void
}

const PAYMENT_METHOD_OPTIONS = (
  Object.entries(PAYMENT_METHOD_LABELS) as [ImmediatePaymentMethod, string][]
).map(([value, label]) => ({ value, label }))

export function PurchaseInvoiceFormModal({
  copyFrom,
  onClose,
  onSaved,
}: PurchaseInvoiceFormModalProps) {
  const vm = usePurchaseInvoiceForm(copyFrom, onSaved)
  const hasPaid = vm.paidAmount.trim() !== '' && compareDecimal(vm.paidAmount, '0', 2) > 0
  const hasUnsavedChanges = Boolean(
    vm.partyId ||
      vm.supplierInvoiceRef.trim() ||
      vm.discount.trim() ||
      vm.paidAmount.trim() ||
      vm.notes.trim() ||
      vm.lines.some((l) => l.item_id || l.gross_quantity.trim()),
  )

  return (
    <ModalDialog
      title={copyFrom ? 'فاتورة شراء جديدة (منسوخة من فاتورة سابقة)' : 'تسجيل فاتورة شراء من مورد'}
      description="أدخل القماش أو المستلزمات والكمية؛ تدخل المخزن فوراً ويُرحّل الحساب للمورد."
      maxWidthClass="max-w-3xl"
      hasUnsavedChanges={hasUnsavedChanges}
      isSaving={vm.isSaving}
      onClose={onClose}
    >
      <form onSubmit={vm.handleSubmit} className="space-y-4">
        <fieldset disabled={vm.isSaving} className="space-y-4">
        {vm.status ? <AlertBanner variant={vm.status.type} message={vm.status.text} /> : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <PartySearchSelect
            id="purchase_supplier"
            label="المورد"
            partyType="supplier"
            selectedId={vm.partyId}
            initialLabel={copyFrom?.supplier_name ?? ''}
            disabled={vm.isSaving}
            error={vm.fieldErrors.party_id}
            onSelect={(nextId) => vm.handleSelectSupplier(nextId)}
          />
          <TextInputField
            id="purchase_date"
            label="تاريخ الفاتورة"
            type="date"
            value={vm.invoiceDate}
            onChange={vm.setInvoiceDate}
            dir="ltr"
            error={vm.fieldErrors.invoice_date}
          />
          <TextInputField
            id="purchase_supplier_ref"
            label="رقم فاتورة المورد (اختياري)"
            value={vm.supplierInvoiceRef}
            onChange={vm.setSupplierInvoiceRef}
            dir="auto"
            placeholder="مثال: 0000092"
            error={vm.fieldErrors.supplier_invoice_ref}
          />
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-bold text-slate-800">الأصناف الواردة</h3>

          {vm.lines.map((line, idx) => (
            <PurchaseLineEditor
              key={idx}
              index={idx}
              line={line}
              canRemove={vm.lines.length > 1}
              disabled={vm.isSaving}
              errors={vm.fieldErrors}
              onSelectItem={(nextId, item) => vm.handleSelectItem(idx, nextId, item)}
              onChange={(patch) => vm.updateLine(idx, patch)}
              onRemove={() => vm.removeLine(idx)}
            />
          ))}

          <button
            type="button"
            onClick={vm.addLine}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة صنف آخر</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
          <TextInputField
            id="purchase_discount"
            label="خصم الفاتورة (جنيه - اختياري)"
            value={vm.discount}
            onChange={vm.setDiscount}
            dir="auto"
            inputMode="decimal"
            placeholder="0"
            error={vm.fieldErrors.discount}
          />
          <TextInputField
            id="purchase_paid"
            label="المدفوع للمورد الآن (جنيه)"
            value={vm.paidAmount}
            onChange={vm.setPaidAmount}
            dir="auto"
            inputMode="decimal"
            placeholder="0"
            error={vm.fieldErrors.paid_amount}
          />
          {hasPaid ? (
            <SelectField
              id="purchase_payment_method"
              label="طريقة الدفع الفوري"
              value={vm.paymentMethod}
              onChange={(val) => vm.setPaymentMethod(val as ImmediatePaymentMethod)}
              options={PAYMENT_METHOD_OPTIONS}
            />
          ) : (
            <div className="flex items-end pb-2 text-xs text-slate-500">
              سيُرحّل كامل الصافي لحساب المورد الآجل.
            </div>
          )}
        </div>

        <InvoiceChequeFields
          idPrefix="purchase"
          partyRole="supplier"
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

        <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-slate-500">إجمالي الأصناف</p>
            <p className="font-bold text-slate-900">
              <span className="num-ltr">{formatMoney(vm.subtotal)}</span> جنيه
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">صافي الفاتورة</p>
            <p className="text-base font-bold text-[#1E3A5F]">
              <span className="num-ltr">{formatMoney(vm.totalAmount)}</span> جنيه
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">
              {vm.hasCheque && compareDecimal(vm.safeCheque, '0', 2) > 0
                ? 'المتبقي على الحساب (شامل الشيك المعلق)'
                : 'المتبقي على الحساب'}
            </p>
            <p className="font-bold text-amber-800">
              <span className="num-ltr">{formatMoney(vm.remainingAmount)}</span> جنيه
            </p>
            {vm.hasCheque && compareDecimal(vm.safeCheque, '0', 2) > 0 ? (
              <p className="text-[10.5px] text-slate-600">
                منه شيك آجل <span className="num-ltr font-semibold">{formatMoney(vm.safeCheque)}</span> + باقي{' '}
                <span className="num-ltr font-semibold">{formatMoney(vm.remainingAfterCheque)}</span> ج
              </p>
            ) : null}
          </div>
        </div>

        <TextAreaField
          id="purchase_notes"
          label="ملاحظات (اختياري)"
          value={vm.notes}
          onChange={vm.setNotes}
          placeholder="أي تفاصيل خاصة بالتوريدة أو الاستلام"
        />

        </fieldset>
        <ModalFormActions
          onCancel={onClose}
          isSaving={vm.isSaving}
          saveLabel="حفظ فاتورة الشراء"
        />
      </form>
    </ModalDialog>
  )
}
