import { Save } from 'lucide-react'
import type { FormEvent } from 'react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextAreaField, TextInputField } from '../../../shared/components/FormField'
import type { FormStatusMessage } from '../../../shared/types/forms'

interface FactoryInfoFormProps {
  factoryName: string
  onFactoryNameChange: (value: string) => void
  subtitle: string
  onSubtitleChange: (value: string) => void
  managementLine: string
  onManagementLineChange: (value: string) => void
  phones: string
  onPhonesChange: (value: string) => void
  address: string
  onAddressChange: (value: string) => void
  footerNotes: string
  onFooterNotesChange: (value: string) => void
  periodClosedThrough: string
  onPeriodClosedThroughChange: (value: string) => void
  status: FormStatusMessage
  isSaving: boolean
  onSubmit: (event: FormEvent) => void
}

export function FactoryInfoForm({
  factoryName,
  onFactoryNameChange,
  subtitle,
  onSubtitleChange,
  managementLine,
  onManagementLineChange,
  phones,
  onPhonesChange,
  address,
  onAddressChange,
  footerNotes,
  onFooterNotesChange,
  periodClosedThrough,
  onPeriodClosedThroughChange,
  status,
  isSaving,
  onSubmit,
}: FactoryInfoFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div>
        <h2 className="text-base font-bold text-slate-900">بيانات المصنع وأعلى الفاتورة</h2>
        <p className="mt-0.5 text-xs text-slate-600">
          تظهر هذه البيانات أعلى فواتير الموردين والتجار وكشوف الحساب عند الطباعة.
        </p>
      </div>

      {status ? <AlertBanner variant={status.type} message={status.text} /> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextInputField
          id="factory_name"
          label="اسم المصنع"
          value={factoryName}
          onChange={onFactoryNameChange}
          placeholder="مثال: مصنع الطنطاوي للملابس الداخلية"
        />

        <TextInputField
          id="subtitle"
          label="الوصف أو التخصص (يظهر تحت اسم المصنع)"
          value={subtitle}
          onChange={onSubtitleChange}
          placeholder="مثال: للملابس الداخلية الرجالي والحريمي"
        />
      </div>

      <TextInputField
        id="management_line"
        label="سطر الإدارة (يظهر في الطباعة والكشوفات — اختياري)"
        value={managementLine}
        onChange={onManagementLineChange}
        placeholder="مثال: تحت إدارة الحاج كمال الطنطاوي"
      />

      <TextInputField
        id="address"
        label="العنوان المطبوع على الفاتورة"
        value={address}
        onChange={onAddressChange}
        placeholder="مثال: المحلة الكبرى — المنطقة الصناعية"
      />

      <TextAreaField
        id="phones"
        label="أرقام التليفون للطباعة على الفاتورة"
        value={phones}
        onChange={onPhonesChange}
        placeholder="مثال: أ/ عبد الرحمن كمال 01030057511 — الحاج محمد عدس 01006689007"
      />

      <TextAreaField
        id="footer_notes"
        label="ملاحظات أسفل الفاتورة (اختياري)"
        value={footerNotes}
        onChange={onFooterNotesChange}
        placeholder="مثال: أي ملاحظة أو تنبيه ثابت يظهر في آخر الفاتورة المطبوعة"
      />

      <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
        <TextInputField
          id="period_closed_through"
          label="إقفال الفترة المحاسبية حتى تاريخ (اختياري)"
          type="date"
          dir="ltr"
          compact
          value={periodClosedThrough}
          onChange={onPeriodClosedThroughChange}
        />
        <p className="mt-1 text-xs text-amber-900">
          يمنع إضافة أو تعديل أو إلغاء أي فواتير أو دفعات أو مرتجعات بتاريخ يساوي أو يسبق هذا التاريخ لحماية تقارير الأشهر المقفلة.
        </p>
      </div>

      <div className="pt-1">
        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#162D4A] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          <span>{isSaving ? 'جاري الحفظ...' : 'حفظ بيانات المصنع'}</span>
        </button>
      </div>
    </form>
  )
}
