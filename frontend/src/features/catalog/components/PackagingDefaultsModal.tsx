import { Plus } from 'lucide-react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { ModalFormActions } from '../../../shared/components/ModalFormActions'
import { usePackagingDefaultsForm } from '../hooks/usePackagingDefaultsForm'
import type { CatalogItem } from '../types'
import { PackagingRowEditor } from './PackagingRowEditor'

interface PackagingDefaultsModalProps {
  finishedItem: CatalogItem
  onClose: () => void
  onSaved: () => void
}

export function PackagingDefaultsModal({
  finishedItem,
  onClose,
  onSaved,
}: PackagingDefaultsModalProps) {
  const vm = usePackagingDefaultsForm(finishedItem, onSaved)

  return (
    <ModalDialog
      title={`تغليف الموديل: ${finishedItem.name}`}
      description={
        finishedItem.unit === 'dozen'
          ? 'حدد المستلزمات لكل قطعة واحدة — البرنامج سيضربها تلقائياً في 12 عند تقفيل الدستة.'
          : 'حدد المستلزمات التي تُخصم تلقائياً لكل قطعة عند تسجيل تقفيل الشيفت.'
      }
      onClose={onClose}
    >
      <form onSubmit={vm.handleSubmit} className="space-y-4">
        {vm.status ? <AlertBanner variant={vm.status.type} message={vm.status.text} /> : null}

        {vm.isLoadingSupplies ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center text-xs text-slate-600">
            جاري تحميل أصناف المستلزمات...
          </div>
        ) : vm.isSuppliesError ? (
          <AlertBanner
            variant="error"
            message="تعذر تحميل أصناف المستلزمات من الكمبيوتر الرئيسي للمصنع."
          />
        ) : vm.supplyOptions.length === 0 ? (
          <AlertBanner
            variant="info"
            message="أضف أولاً أصناف المستلزمات (مثل الأكياس والبوسترات) من تبويب مستلزمات وتغليف."
          />
        ) : null}

        {vm.rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-600">
            لا توجد مستلزمات تغليف مربوطة بهذا الموديل حالياً. اضغط الزر بالأسفل لإضافة كيس أو بوستر.
          </p>
        ) : (
          <div className="space-y-3">
            {vm.rows.map((row, idx) => (
              <PackagingRowEditor
                key={idx}
                index={idx}
                row={row}
                options={vm.supplyOptions}
                onChange={(patch) => vm.updateRow(idx, patch)}
                onRemove={() => vm.removeRow(idx)}
              />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={vm.addRow}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Plus className="h-4 w-4" />
          <span>إضافة كيس أو بوستر</span>
        </button>

        <ModalFormActions
          onCancel={onClose}
          isSaving={vm.isSaving}
          saveLabel="حفظ التغليف"
        />
      </form>
    </ModalDialog>
  )
}
