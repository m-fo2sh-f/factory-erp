import { KeyRound } from 'lucide-react'
import type { FormEvent } from 'react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { PasswordField } from '../../../shared/components/PasswordField'
import type { FormStatusMessage } from '../../../shared/types/forms'

interface PasswordFormProps {
  currentPassword: string
  onCurrentPasswordChange: (value: string) => void
  newPassword: string
  onNewPasswordChange: (value: string) => void
  confirmPassword: string
  onConfirmPasswordChange: (value: string) => void
  status: FormStatusMessage
  isSaving: boolean
  onSubmit: (event: FormEvent) => void
}

export function PasswordForm({
  currentPassword,
  onCurrentPasswordChange,
  newPassword,
  onNewPasswordChange,
  confirmPassword,
  onConfirmPasswordChange,
  status,
  isSaving,
  onSubmit,
}: PasswordFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div>
        <h2 className="text-base font-bold text-slate-900">تغيير كلمة المرور لهذا المصنع</h2>
        <p className="mt-0.5 text-xs text-slate-600">
          عند تغيير كلمة المرور يتم تسجيل خروج باقي الأجهزة المتصلة للحماية.
        </p>
      </div>

      {status ? <AlertBanner variant={status.type} message={status.text} /> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <PasswordField
          id="current_password"
          label="كلمة المرور الحالية"
          value={currentPassword}
          onChange={onCurrentPasswordChange}
          autoComplete="current-password"
          placeholder="أدخل كلمة المرور الحالية"
        />

        <PasswordField
          id="new_password"
          label="كلمة المرور الجديدة"
          value={newPassword}
          onChange={onNewPasswordChange}
          autoComplete="new-password"
          placeholder="6 أحرف على الأقل"
        />

        <PasswordField
          id="confirm_password"
          label="تأكيد كلمة المرور الجديدة"
          value={confirmPassword}
          onChange={onConfirmPasswordChange}
          autoComplete="new-password"
          placeholder="أعد كتابة كلمة المرور"
        />
      </div>

      <div className="pt-1">
        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <KeyRound className="h-4 w-4" />
          <span>{isSaving ? 'جاري التحديث...' : 'تحديث كلمة المرور'}</span>
        </button>
      </div>
    </form>
  )
}
