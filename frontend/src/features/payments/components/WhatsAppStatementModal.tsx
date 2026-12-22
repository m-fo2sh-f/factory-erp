import { Copy, Download, ExternalLink, MessageCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { ModalDialog } from '../../../shared/components/ModalDialog'
import { buildWhatsAppUrl } from '../utils/whatsappStatement'

export interface StatementPageAsset {
  blob: Blob
  fileName: string
}

interface WhatsAppStatementModalProps {
  partyName: string
  waPhone: string | null
  rawPhone: string | null
  caption: string
  pages: StatementPageAsset[]
  autoCopiedFirst: boolean
  onClose: () => void
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function WhatsAppStatementModal({
  partyName,
  waPhone,
  rawPhone,
  caption,
  pages,
  autoCopiedFirst,
  onClose,
}: WhatsAppStatementModalProps) {
  const totalPages = pages.length
  const isMultiPage = totalPages > 1

  const previewUrls = useMemo(
    () => pages.map((p) => URL.createObjectURL(p.blob)),
    [pages],
  )

  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'info' | 'error'; text: string }>(
    () => {
      if (isMultiPage) {
        return {
          type: 'info',
          text: autoCopiedFirst
            ? `الكشف طويل فتم تقسيمه إلى ${totalPages} صفحات A4 واضحة بدون بكسلة. تم نسخ صفحة 1 — انسخ وأرسل باقي الصفحات بالترتيب داخل واتساب (أو احفظه PDF من زر الطباعة).`
            : `الكشف طويل فتم تقسيمه إلى ${totalPages} صفحات A4 واضحة بدون بكسلة — يمكنك نسخ أو تحميل كل صفحة بالترتيب.`,
        }
      }
      return autoCopiedFirst
        ? {
            type: 'success',
            text: waPhone
              ? 'تم نسخ صورة كشف الحساب! اضغط «فتح واتساب» ثم لصق (Ctrl+V) داخل المحادثة لإرسال الصورة.'
              : 'تم نسخ صورة كشف الحساب! لا يوجد رقم موبايل مسجل للطرف، يمكنك لصقها في واتساب يدوياً.',
          }
        : {
            type: 'info',
            text: waPhone
              ? 'اضغط «تحميل الصورة» أو «نسخ الصورة» ثم أرسلها في محادثة واتساب.'
              : 'لا يوجد رقم موبايل مسجل للطرف — حمّل الصورة أو انسخها وأرسلها يدوياً.',
          }
    },
  )

  useEffect(() => {
    return () => {
      previewUrls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [previewUrls])

  const handleCopyPage = async (pageIndex: number) => {
    const page = pages[pageIndex]
    if (!page) return
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('clipboard-unsupported')
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': page.blob })])
      setStatusMsg({
        type: 'success',
        text: isMultiPage
          ? `تم نسخ صفحة ${pageIndex + 1} من ${totalPages} — اضغط لصق (Ctrl+V) داخل واتساب.`
          : 'تم نسخ الصورة للحافظة — اضغط لصق (Ctrl+V) داخل واتساب.',
      })
    } catch {
      setStatusMsg({
        type: 'error',
        text: 'المتصفح لم يسمح بالنسخ المباشر — استخدم زر «تحميل» وأرسل الصورة من جهازك.',
      })
    }
  }

  const handleDownloadAll = () => {
    pages.forEach((page, idx) => {
      setTimeout(() => triggerDownload(page.blob, page.fileName), idx * 250)
    })
    setStatusMsg({
      type: 'success',
      text: isMultiPage
        ? `جاري تحميل ${totalPages} صور عالية الدقة لكشف الحساب.`
        : 'تم تحميل صورة كشف الحساب بنجاح.',
    })
  }

  const handleOpenWhatsApp = () => {
    if (!waPhone) return
    window.open(buildWhatsAppUrl(waPhone, caption), '_blank', 'noopener,noreferrer')
  }

  return (
    <ModalDialog
      title={`إرسال كشف حساب واتساب: ${partyName}`}
      description={
        rawPhone
          ? `الرقم المسجل: ${rawPhone}${isMultiPage ? ` • ${totalPages} صفحات A4` : ''}`
          : `لا يوجد رقم موبايل مسجل لهذا الطرف${isMultiPage ? ` • ${totalPages} صفحات A4` : ''}`
      }
      maxWidthClass="max-w-2xl"
      onClose={onClose}
    >
      <div className="space-y-4">
        <AlertBanner variant={statusMsg.type} message={statusMsg.text} />

        <div className="flex flex-wrap gap-2">
          {waPhone ? (
            <button
              type="button"
              onClick={handleOpenWhatsApp}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <MessageCircle className="h-4 w-4" />
              <span>فتح واتساب بالرقم</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {!isMultiPage ? (
            <button
              type="button"
              onClick={() => handleCopyPage(0)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 text-xs font-semibold text-white hover:bg-[#162D4A]"
            >
              <Copy className="h-4 w-4" />
              <span>نسخ الصورة</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleDownloadAll}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            <span>{isMultiPage ? `تحميل كل الصفحات (${totalPages} صور)` : 'تحميل الصورة (PNG)'}</span>
          </button>
        </div>

        <div className="max-h-[55vh] space-y-3 overflow-auto rounded-lg border border-slate-200 bg-slate-100 p-2.5">
          {pages.map((page, idx) => (
            <div key={page.fileName} className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-2">
              {isMultiPage ? (
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <span className="text-xs font-bold text-slate-800">
                    صفحة {idx + 1} من {totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyPage(idx)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-md bg-[#1E3A5F] px-2.5 text-[11px] font-semibold text-white hover:bg-[#162D4A]"
                    >
                      <Copy className="h-3 w-3" />
                      <span>نسخ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerDownload(page.blob, page.fileName)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3 w-3" />
                      <span>تحميل</span>
                    </button>
                  </div>
                </div>
              ) : null}
              <img
                src={previewUrls[idx]}
                alt={`صورة كشف حساب ${partyName} - صفحة ${idx + 1}`}
                className="mx-auto w-full rounded border border-slate-200 bg-white"
              />
            </div>
          ))}
        </div>
      </div>
    </ModalDialog>
  )
}
