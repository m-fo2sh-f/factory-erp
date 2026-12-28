interface InvoiceHeaderPreviewProps {
  factoryName: string
  subtitle: string
  managementLine: string
  address: string
  phones: string
  footerNotes: string
}

export function InvoiceHeaderPreview({
  factoryName,
  subtitle,
  managementLine,
  address,
  phones,
  footerNotes,
}: InvoiceHeaderPreviewProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="mb-3 text-sm font-bold text-slate-800">معاينة رأس الفاتورة المطبوعة</h3>
      <div className="rounded-lg border border-slate-300 bg-[#FAF9F6] p-4 text-slate-900">
        <div className="flex items-start justify-between gap-3 border-b border-slate-300 pb-3">
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold">{factoryName || 'اسم المصنع'}</p>
            {subtitle ? <p className="text-xs text-slate-700">{subtitle}</p> : null}
            {managementLine ? <p className="text-xs font-semibold text-slate-800">{managementLine}</p> : null}
            {phones ? <p className="mt-1 whitespace-pre-line text-xs text-slate-700">{phones}</p> : null}
          </div>
          <div className="shrink-0 text-left">
            {address ? <p className="text-xs font-medium text-slate-700">{address}</p> : null}
            <p className="mt-1 text-xs font-bold text-slate-600">
              رقم الفاتورة: <span className="num-ltr">000001</span>
            </p>
          </div>
        </div>
        <div className="py-3 text-center text-xs text-slate-500">
          هنا تظهر تفاصيل الأصناف والأوزان والرصيد السابق والإجمالي النهائي...
        </div>
        {footerNotes ? (
          <div className="whitespace-pre-line border-t border-slate-200 pt-2 text-center text-xs text-slate-600">
            {footerNotes}
          </div>
        ) : null}
      </div>
    </div>
  )
}
