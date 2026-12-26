import { Save } from 'lucide-react'
import { useModalCloseGuard } from './modalCloseContext'

interface ModalFormActionsProps {
  onCancel: () => void
  isSaving: boolean
  saveLabel: string
  savingLabel?: string
}

export function ModalFormActions({
  onCancel,
  isSaving,
  saveLabel,
  savingLabel = 'جاري الحفظ...',
}: ModalFormActionsProps) {
  const guardedCancel = useModalCloseGuard(onCancel)
  return (
    <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
      <button
        type="button"
        disabled={isSaving}
        onClick={guardedCancel}
        className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      >
        إلغاء
      </button>
      <button
        type="submit"
        disabled={isSaving}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-5 py-2 text-sm font-semibold text-white hover:bg-[#162D4A] disabled:opacity-60"
      >
        <Save className="h-4 w-4" />
        <span>{isSaving ? savingLabel : saveLabel}</span>
      </button>
    </div>
  )
}
