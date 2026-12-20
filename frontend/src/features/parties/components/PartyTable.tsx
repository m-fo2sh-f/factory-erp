import { FileText, Pencil, Phone } from 'lucide-react'
import { SUPPLIER_CATEGORY_LABELS, type PartyItem } from '../types'
import { getPartyBalanceDisplay } from '../utils/balanceDisplay'

interface PartyTableProps {
  parties: PartyItem[]
  onEdit: (party: PartyItem) => void
  onOpenLedger: (party: PartyItem) => void
}

export function PartyTable({ parties, onEdit, onOpenLedger }: PartyTableProps) {
  return (
    <div className="space-y-3">
      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {parties.map((party) => {
          const balance = getPartyBalanceDisplay(party.type, party.current_balance)
          const subtitle =
            party.type === 'supplier' && party.supplier_category
              ? SUPPLIER_CATEGORY_LABELS[party.supplier_category]
              : party.address || 'تاجر ملابس جاهزة'

          return (
            <div key={party.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">{party.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
                </div>
                {!party.is_active ? (
                  <span className="shrink-0 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    موقوف
                  </span>
                ) : null}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div>
                  <p className="text-base font-bold text-slate-900">
                    <span className="num-ltr">{balance.formattedAbs}</span>{' '}
                    <span className="text-xs font-medium text-slate-500">جنيه</span>
                  </p>
                  <p className={`text-xs font-semibold ${balance.badgeClass}`}>{balance.caption}</p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenLedger(party)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>كشف الحساب</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onEdit(party)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>تعديل</span>
                  </button>
                </div>
              </div>
              {party.phone ? (
                <p className="mt-2 inline-flex items-center gap-1 text-xs text-slate-600">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  <span className="num-ltr">{party.phone}</span>
                </p>
              ) : null}
            </div>
          )
        })}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
              <tr>
                <th className="px-4 py-3">الاسم</th>
                <th className="px-4 py-3">التواصل</th>
                <th className="px-4 py-3">الرصيد الحالي</th>
                <th className="px-4 py-3 text-left">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {parties.map((party) => {
                const balance = getPartyBalanceDisplay(party.type, party.current_balance)

                return (
                  <tr key={party.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{party.name}</span>
                        {!party.is_active ? (
                          <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            موقوف
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {party.type === 'supplier' && party.supplier_category
                          ? SUPPLIER_CATEGORY_LABELS[party.supplier_category]
                          : party.address || 'تاجر ملابس جاهزة'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {party.phone ? (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          <span className="num-ltr">{party.phone}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">غير مسجل</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">
                        <span className="num-ltr">{balance.formattedAbs}</span>{' '}
                        <span className="text-xs font-medium text-slate-500">جنيه</span>
                      </p>
                      <p className={`text-[11px] font-semibold ${balance.badgeClass}`}>
                        {balance.caption}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-left">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenLedger(party)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>كشف الحساب</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEdit(party)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>تعديل</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
