import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { SelectField } from '../../../shared/components/SelectField'
import { usePartyForm } from '../hooks/usePartyForm'
import {
  SUPPLIER_CATEGORY_LABELS,
  type OpeningBalanceDirection,
  type PartyItem,
  type PartyType,
  type SupplierCategory,
} from '../types'

interface PartyFormModalProps {
  defaultType: PartyType
  editingParty: PartyItem | null
  onClose: () => void
  onSaved: () => void
}

const SUPPLIER_CATEGORY_OPTIONS = (
  Object.entries(SUPPLIER_CATEGORY_LABELS) as [SupplierCategory, string][]
).map(([value, label]) => ({ value, label }))

export function PartyFormModal({
  defaultType,
  editingParty,
  onClose,
  onSaved,
}: PartyFormModalProps) {
  const vm = usePartyForm(defaultType, editingParty, onSaved)
  const isTrader = vm.type === 'trader'

  return (
    <ModalDialog
      title={editingParty ? `تعديل حساب: ${editingParty.name}` : isTrader ? 'إضافة تاجر جديد' : 'إضافة مورد جديد'}
      description={
        isTrader
          ? 'حدد المبلغ إن كان على التاجر حساب قديم قبل بداية البرنامج.'
          : 'حدد المبلغ إن كان للمورد حساب قديم قبل بداية البرنامج.'
      }
      isSaving={vm.isSaving}
      onClose={onClose}
    >
      <form onSubmit={vm.handleSubmit} className="space-y-4">
        <fieldset disabled={vm.isSaving} className="space-y-4">
        {vm.status ? <AlertBanner variant={vm.status.type} message={vm.status.text} /> : null}

        {!editingParty ? (
          <SelectField
            id="party_type"
            label="نوع الحساب"
            value={vm.type}
            onChange={(val) => vm.setType(val as PartyType)}
            options={[
              { value: 'trader', label: 'تاجر (يأخذ ملابس جاهزة)' },
              { value: 'supplier', label: 'مورد (يورد قماش أو مستلزمات)' },
            ]}
          />
        ) : null}

        <TextInputField
          id="party_name"
          label={isTrader ? 'اسم التاجر' : 'اسم المورد'}
          value={vm.name}
          onChange={vm.setName}
          placeholder={isTrader ? 'مثال: الحاج السيد عبد النعيم' : 'مثال: شركة إيمان وشيرين'}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextInputField
            id="party_phone"
            label="رقم التليفون"
            value={vm.phone}
            onChange={vm.setPhone}
            dir="auto"
            inputMode="tel"
            placeholder="010xxxxxxxx"
          />

          {vm.type === 'supplier' ? (
            <SelectField
              id="supplier_category"
              label="تخصص المورد"
              value={vm.supplierCategory}
              onChange={(val) => vm.setSupplierCategory(val as SupplierCategory)}
              options={SUPPLIER_CATEGORY_OPTIONS}
            />
          ) : (
            <TextInputField
              id="party_address"
              label="العنوان (اختياري)"
              value={vm.address}
              onChange={vm.setAddress}
              placeholder="مثال: المحلة الكبرى"
            />
          )}
        </div>

        {vm.type === 'supplier' ? (
          <TextInputField
            id="party_address"
            label="العنوان (اختياري)"
            value={vm.address}
            onChange={vm.setAddress}
            placeholder="مثال: المحلة الكبرى"
          />
        ) : null}

        <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
          <TextInputField
            id="party_opening_balance"
            label="رصيد أول المدة (جنيه)"
            value={vm.openingAmount}
            onChange={vm.setOpeningAmount}
            dir="auto"
            inputMode="decimal"
            placeholder="0"
          />

          <SelectField
            id="party_opening_direction"
            label="اتجاه الرصيد"
            value={vm.openingDirection}
            onChange={(val) => vm.setOpeningDirection(val as OpeningBalanceDirection)}
            options={
              isTrader
                ? [
                    { value: 'normal', label: 'لنا عند التاجر' },
                    { value: 'reverse', label: 'له رصيد عندنا' },
                  ]
                : [
                    { value: 'normal', label: 'علينا للمورد' },
                    { value: 'reverse', label: 'لنا رصيد عند المورد' },
                  ]
            }
          />
        </div>

        <TextAreaField
          id="party_notes"
          label="ملاحظات (اختياري)"
          value={vm.notes}
          onChange={vm.setNotes}
          placeholder="أي ملاحظات خاصة بالتعامل"
        />

        {editingParty ? (
          <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-slate-800">
            <input
              type="checkbox"
              checked={vm.isActive}
              onChange={(e) => vm.setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            <span>الحساب نشط</span>
          </label>
        ) : null}

        </fieldset>
        <ModalFormActions
          onCancel={onClose}
          isSaving={vm.isSaving}
          saveLabel="حفظ الحساب"
        />
      </form>
    </ModalDialog>
  )
}
