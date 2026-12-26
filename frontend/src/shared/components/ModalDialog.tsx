import { X } from 'lucide-react'
import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ModalCloseContext } from './modalCloseContext'

// Global stack ensures Escape ONLY closes the topmost modal when dialogs are nested.
const openModalStack: symbol[] = []

interface ModalDialogProps {
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  maxWidthClass?: string
  hideHeaderOnPrint?: boolean
  hasUnsavedChanges?: boolean
  isSaving?: boolean
}

export function ModalDialog({
  title,
  description,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
  hideHeaderOnPrint = false,
  hasUnsavedChanges = false,
  isSaving = false,
}: ModalDialogProps) {
  const onCloseRef = useRef(onClose)
  const dirtyRef = useRef(hasUnsavedChanges)
  const savingRef = useRef(isSaving)
  const panelRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const instanceIdRef = useRef<symbol>(Symbol('modal'))

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    dirtyRef.current = hasUnsavedChanges
  }, [hasUnsavedChanges])

  useEffect(() => {
    savingRef.current = isSaving
  }, [isSaving])

  const requestClose = useCallback(() => {
    if (savingRef.current) return
    if (dirtyRef.current) {
      const ok = window.confirm('لديك بيانات غير محفوظة في النموذج — هل تريد الإغلاق وفقدان التعديلات؟')
      if (!ok) return
    }
    onCloseRef.current()
  }, [])

  useEffect(() => {
    const id = instanceIdRef.current
    openModalStack.push(id)
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const panel = panelRef.current
    if (panel) {
      const firstFocusable = panel.querySelector<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])',
      )
      firstFocusable?.focus()
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const isTopmost = openModalStack[openModalStack.length - 1] === id
      if (!isTopmost) return

      if (event.key === 'Escape') {
        event.preventDefault()
        requestClose()
        return
      }

      if (event.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
          ),
        )
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      const idx = openModalStack.lastIndexOf(id)
      if (idx >= 0) openModalStack.splice(idx, 1)
      window.removeEventListener('keydown', handleKeyDown)
      previousFocusRef.current?.focus?.()
    }
  }, [requestClose])

  return createPortal(
    <ModalCloseContext.Provider value={requestClose}>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 p-0 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="fixed inset-0" onClick={requestClose} />
        <div
          ref={panelRef}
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
              disabled={isSaving}
              onClick={requestClose}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="print-modal-body overflow-y-auto p-5">{children}</div>
        </div>
      </div>
    </ModalCloseContext.Provider>,
    document.body,
  )
}
