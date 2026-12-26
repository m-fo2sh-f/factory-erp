import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { FieldHint, SelectField } from '../../../shared/components/SelectField'
import { mulDecimal } from '../../../shared/utils/decimalCalc'
import { formatMoney } from '../../../shared/utils/formatters'
import { isNonNegativeMoney } from '../../../shared/utils/validation'
import { useItemForm } from '../hooks/useItemForm'
import {
  ITEM_SHORT_UNIT_LABELS,
  ITEM_TYPE_LABELS,
  ITEM_UNIT_LABELS,
  type CatalogItem,
  type ItemType,
  type ItemUnit,
} from '../types'

interface ItemFormModalProps {
  defaultType: ItemType
  editingItem: CatalogItem | null
  onClose: () => void
  onSaved: () => void
}

const ITEM_TYPE_OPTIONS = (Object.entries(ITEM_TYPE_LABELS) as [ItemType, string][]).map(
  ([value, label]) => ({ value, label }),
)

const ALLOWED_UNITS_BY_TYPE: Record<ItemType, ItemUnit[]> = {
  fabric: ['kg'],
  supply: ['piece', 'cone', 'pack', 'kg'],
  finished: ['piece'],
}

export function ItemFormModal({
  defaultType,
  editingItem,
  onClose,
  onSaved,
}: ItemFormModalProps) {
  const vm = useItemForm(defaultType, editingItem, onSaved)
  const unitWord = ITEM_SHORT_UNIT_LABELS[vm.unit]
  const isFinishedPiece = vm.type === 'finished' && vm.unit === 'piece'
  const isFabricLocked = vm.type === 'fabric' && vm.unit === 'kg'
  const allowedUnits = ALLOWED_UNITS_BY_TYPE[vm.type]
  const unitOptions = allowedUnits.map((value) => ({
    value,
    label: ITEM_UNIT_LABELS[value],
  }))
  const dozenSalePreview =
    isFinishedPiece && vm.defaultSalePrice.trim() !== '' && isNonNegativeMoney(vm.defaultSalePrice)
      ? mulDecimal(vm.defaultSalePrice.trim(), '12', 2)
      : null

  return (
    <ModalDialog
      title={editingItem ? `تعديل صنف: ${editingItem.name}` : 'إضافة صنف جديد'}
      description="أدخل اسم الصنف ووحدته ووصفه. الكود يتولد تلقائياً لو تركته فارغاً."
      isSaving={vm.isSaving}
      onClose={onClose}
    >
      <form onSubmit={vm.handleSubmit} className="space-y-4">
        <fieldset disabled={vm.isSaving} className="space-y-4">
        {vm.status ? <AlertBanner variant={vm.status.type} message={vm.status.text} /> : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextInputField
            id="item_name"
            label="اسم الصنف"
            value={vm.name}
            onChange={vm.setName}
            placeholder="مثال: قماش فاسيه مكس / بيجامة زرار"
          />

          <TextInputField
            id="item_code"
            label="كود الصنف (اختياري)"
            value={vm.code}
            onChange={vm.setCode}
            dir="auto"
            placeholder="يتولد تلقائياً"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField
            id="item_type"
            label="نوع الصنف"
            value={vm.type}
            disabled={vm.hasStock}
            onChange={(val) => vm.handleTypeChange(val as ItemType)}
            options={ITEM_TYPE_OPTIONS}
          />

          <div className="space-y-1.5">
            {isFinishedPiece ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-slate-800">وحدة التخزين</span>
                <div className="flex min-h-11 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-800">
                  قطعة
                </div>
              </div>
            ) : isFabricLocked ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-slate-800">وحدة التخزين</span>
                <div className="flex min-h-11 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-800">
                  كيلو
                </div>
              </div>
            ) : (
              <>
                <SelectField
                  id="item_unit"
                  label="وحدة القياس"
                  value={vm.unit}
                  disabled={vm.hasStock}
                  onChange={(val) => vm.setUnit(val as ItemUnit)}
                  options={unitOptions}
                />
                {vm.hasStock ? (
                  <FieldHint>لا يمكن تغيير النوع أو الوحدة لوجود رصيد فعلي للصنف بالمخزن</FieldHint>
                ) : null}
              </>
            )}
          </div>
        </div>

        <div
          className={`grid grid-cols-1 gap-4 ${vm.type === 'finished' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}
        >
          <TextInputField
            id="item_min_stock"
            label={`حد تنبيه النواقص (${unitWord})`}
            value={vm.minStock}
            onChange={vm.setMinStock}
            dir="auto"
            inputMode="decimal"
            placeholder="0"
          />

          <TextInputField
            id="item_cost_price"
            label={
              vm.type === 'finished'
                ? `تكلفة تقديرية (${unitWord})`
                : `سعر الشراء (${unitWord})`
            }
            value={vm.defaultCostPrice}
            onChange={vm.setDefaultCostPrice}
            dir="auto"
            inputMode="decimal"
            placeholder="0"
          />

          {vm.type === 'finished' ? (
            <div className="space-y-1">
              <TextInputField
                id="item_sale_price"
                label={`سعر البيع (${unitWord})`}
                value={vm.defaultSalePrice}
                onChange={vm.setDefaultSalePrice}
                dir="auto"
                inputMode="decimal"
                placeholder="اختياري"
              />
              {dozenSalePreview ? (
                <FieldHint>
                  يعادل <span className="num-ltr font-semibold">{formatMoney(dozenSalePreview)}</span>{' '}
                  جنيه / دستة
                </FieldHint>
              ) : null}
            </div>
          ) : null}
        </div>

        <TextAreaField
          id="item_description"
          label="وصف الشكل أو الاستخدام (اختياري)"
          value={vm.description}
          onChange={vm.setDescription}
          placeholder="مثال: لون أسود / يُستخدم لبيجامة زرار"
        />

        {editingItem ? (
          <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-slate-800">
            <input
              type="checkbox"
              checked={vm.isActive}
              onChange={(e) => vm.setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            <span>الصنف متاح ونشط</span>
          </label>
        ) : null}

        </fieldset>
        <ModalFormActions
          onCancel={onClose}
          isSaving={vm.isSaving}
          saveLabel="حفظ الصنف"
        />
      </form>
    </ModalDialog>
  )
}
