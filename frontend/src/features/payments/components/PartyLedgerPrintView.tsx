import { formatArabicDate, formatMoney } from '../../../shared/utils/formatters'
import type { PartyItem } from '../../parties/types'
import { getPartyBalanceDisplay } from '../../parties/utils/balanceDisplay'
import type { FactorySettings } from '../../settings/types'
import {
  LEDGER_LINES_SEPARATOR,
  formatLedgerDescription,
  formatLedgerEntryLine,
  formatLedgerPaymentHint,
  type LedgerResponse,
} from '../utils/ledgerFormat'

interface PartyLedgerPrintViewProps {
  party: PartyItem
  ledger: LedgerResponse
  settings: FactorySettings | null
  from: string
  to: string
  printDate: string
}

export function PartyLedgerPrintView({
  party,
  ledger,
  settings,
  from,
  to,
  printDate,
}: PartyLedgerPrintViewProps) {
  const opening = getPartyBalanceDisplay(party.type, ledger.opening_balance)
  const balance = getPartyBalanceDisplay(party.type, ledger.closing_balance)
  const partyRoleLabel = party.type === 'trader' ? 'تاجر' : 'مورد'
  const phone = ledger.party.phone || party.phone

  const periodLabel =
    from && to
      ? `من ${formatArabicDate(from)} إلى ${formatArabicDate(to)}`
      : from
        ? `من ${formatArabicDate(from)} حتى تاريخه`
        : to
          ? `حتى ${formatArabicDate(to)}`
          : 'كامل الحساب'

  return (
    <section className="print-only text-black" dir="rtl">
      <div className="mb-2.5 flex items-start justify-between border-b-2 border-slate-900 pb-2">
        <div>
          <h1 className="text-base font-bold text-slate-900">
            {settings?.factory_name || 'مصنع الطنطاوي'}
          </h1>
          {settings?.subtitle ? (
            <p className="text-[10px] text-slate-700">{settings.subtitle}</p>
          ) : null}
          {settings?.management_line ? (
            <p className="text-[10px] font-semibold text-slate-800">{settings.management_line}</p>
          ) : null}
          {settings?.phones || settings?.address ? (
            <p className="mt-0.5 text-[9px] text-slate-600">
              {[settings?.address, settings?.phones].filter(Boolean).join(' • ')}
            </p>
          ) : null}
        </div>
        <div className="text-left">
          <p className="text-sm font-bold text-slate-900">كشف حساب {partyRoleLabel}</p>
          <p className="text-[10px] font-semibold text-slate-700">الفترة: {periodLabel}</p>
          <p className="num-ltr text-[9px] text-slate-600">
            تاريخ الطباعة: {formatArabicDate(printDate)}
          </p>
        </div>
      </div>

      <div className="mb-2.5 overflow-hidden rounded border border-slate-400 bg-slate-50 text-[10px]">
        <div className="flex items-center justify-between gap-2 border-b border-slate-300 bg-white px-2.5 py-1.5">
          <div className="flex items-baseline gap-2">
            <span className="text-[9.5px] font-semibold text-slate-600">اسم {partyRoleLabel}:</span>
            <span className="text-xs font-bold text-slate-900">{party.name}</span>
          </div>
          {phone ? (
            <span className="num-ltr text-[9.5px] font-semibold text-slate-700">{phone}</span>
          ) : null}
        </div>
        <div className="grid grid-cols-4 divide-x divide-x-reverse divide-slate-300 text-center">
          <div className="px-2 py-1.5">
            <p className="text-[9px] text-slate-600">رصيد سابق</p>
            <p className="num-ltr mt-0.5 text-[11px] font-bold text-slate-900">
              {opening.formattedAbs}
            </p>
            <p className="text-[8px] font-semibold text-slate-600">{opening.caption}</p>
          </div>
          <div className="px-2 py-1.5">
            <p className="text-[9px] text-slate-600">إجمالي الإضافات</p>
            <p className="num-ltr mt-0.5 text-[11px] font-bold text-slate-900">
              {formatMoney(ledger.total_additions)}
            </p>
          </div>
          <div className="px-2 py-1.5">
            <p className="text-[9px] text-slate-600">إجمالي المدفوعات والتنزيلات</p>
            <p className="num-ltr mt-0.5 text-[11px] font-bold text-emerald-800">
              {formatMoney(ledger.total_deductions)}
            </p>
          </div>
          <div className="bg-sky-50 px-2 py-1.5">
            <p className="text-[9px] font-bold text-[#1E3A5F]">إجمالي الحساب</p>
            <p className="num-ltr mt-0.5 text-xs font-bold text-slate-950">
              {balance.formattedAbs}
            </p>
            <p className="text-[8.5px] font-semibold text-[#1E3A5F]">{balance.formalCaption}</p>
          </div>
        </div>
      </div>

      <table className="w-full border-collapse text-right text-[9.5px] leading-tight">
        <thead>
          <tr className="border-y border-slate-900 bg-slate-100 font-bold text-slate-900">
            <th className="w-[62px] border border-slate-400 px-1.5 py-1">التاريخ</th>
            <th className="border border-slate-400 px-1.5 py-1">البيان والتفاصيل (الأصناف والكميات / الدفعات)</th>
            <th className="w-[64px] border border-slate-400 px-1.5 py-1 text-center">إضافة</th>
            <th className="w-[64px] border border-slate-400 px-1.5 py-1 text-center">تنزيل</th>
            <th className="w-[72px] border border-slate-400 px-1.5 py-1 text-center">الرصيد</th>
          </tr>
        </thead>
        <tbody>
          {ledger.entries.length === 0 ? (
            <tr>
              <td colSpan={5} className="border border-slate-300 px-2 py-4 text-center text-slate-600">
                لا توجد حركات مسجلة في هذه الفترة.
              </td>
            </tr>
          ) : (
            ledger.entries.map((row) => {
              const paymentHint = formatLedgerPaymentHint(row.payment_meta)
              return (
                <tr key={row.id} className="align-top">
                  <td className="num-ltr whitespace-nowrap border border-slate-300 px-1.5 py-1 text-slate-800">
                    {formatArabicDate(row.transaction_date)}
                  </td>
                  <td className="border border-slate-300 px-1.5 py-1">
                    <div className="flex flex-wrap items-baseline gap-x-1.5">
                      <span className="font-bold text-slate-900">
                        {formatLedgerDescription(row.description, row.reference_number)}
                      </span>
                      {row.reference_number ? (
                        <span className="num-ltr text-[8.5px] font-normal text-slate-500">
                          #{row.reference_number}
                        </span>
                      ) : null}
                      {paymentHint ? (
                        <span className="text-[8.5px] text-slate-700">({paymentHint})</span>
                      ) : null}
                    </div>
                    {row.lines.length > 0 ? (
                      <p className="mt-0.5 text-[9px] text-slate-800">
                        {row.lines.map(formatLedgerEntryLine).join(LEDGER_LINES_SEPARATOR)}
                      </p>
                    ) : null}
                  </td>
                  <td className="num-ltr whitespace-nowrap border border-slate-300 px-1.5 py-1 text-center text-slate-900">
                    {Number(row.addition) > 0 ? formatMoney(row.addition) : '—'}
                  </td>
                  <td className="num-ltr whitespace-nowrap border border-slate-300 px-1.5 py-1 text-center text-slate-900">
                    {Number(row.deduction) > 0 ? formatMoney(row.deduction) : '—'}
                  </td>
                  <td className="num-ltr whitespace-nowrap border border-slate-300 px-1.5 py-1 text-center font-bold text-slate-950">
                    {formatMoney(row.balance_after)}
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>

      <div className="mt-2.5 flex items-center justify-between border-t border-slate-400 pt-1.5 text-[9px] text-slate-700">
        <span>عدد الحركات: {ledger.entries.length} • الترتيب: من الأحدث للأقدم</span>
        <span>توقيع المحاسب: ____________ &nbsp;&nbsp; توقيع المستلم: ____________</span>
      </div>
    </section>
  )
}
