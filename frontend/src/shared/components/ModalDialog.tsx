import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface ModalDialogProps {
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  maxWidthClass?: string
  hideHeaderOnPrint?: boolean
}

export function ModalDialog({
  title,
  description,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
  hideHeaderOnPrint = false,
}: ModalDialogProps) {
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fixed inset-0" onClick={onClose} />
      <div
        className={`relative z-10 flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-slate-200 bg-white shadow-lg sm:rounded-xl ${maxWidthClass}`}
      >
        <div
          className={`flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 ${
            hideHeaderOnPrint ? 'print-hidden' : ''
          }`}
        >
          <div>
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
            {description ? (
              <p className="mt-0.5 text-xs text-slate-600">{description}</p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="إغلاق النافذة"
            onClick={onClose}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="print-modal-body overflow-y-auto p-5">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
