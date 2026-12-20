import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { extractApiErrorMessage } from '../../../shared/api/client'
import type { FormStatusMessage } from '../../../shared/types/forms'
import { updatePasswordRequest } from '../../auth/api/authApi'

export function usePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [status, setStatus] = useState<FormStatusMessage>(null)

  const mutation = useMutation({
    mutationFn: updatePasswordRequest,
    onSuccess: () => {
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setStatus({ type: 'success', text: 'تم تغيير كلمة المرور بنجاح' })
    },
    onError: (error) => {
      setStatus({
        type: 'error',
        text: extractApiErrorMessage(error, 'تعذر تغيير كلمة المرور'),
      })
    },
  })

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setStatus(null)

    if (!currentPassword || !newPassword || !confirmPassword) {
      setStatus({ type: 'error', text: 'يرجى ملء جميع حقول كلمة المرور' })
      return
    }

    if (newPassword.length < 6) {
      setStatus({ type: 'error', text: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل' })
      return
    }

    if (newPassword !== confirmPassword) {
      setStatus({ type: 'error', text: 'كلمة المرور الجديدة وتأكيدها غير متطابقتين' })
      return
    }

    mutation.mutate({
      current_password: currentPassword,
      password: newPassword,
      password_confirmation: confirmPassword,
    })
  }

  return {
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    status,
    isSaving: mutation.isPending,
    handleSubmit,
  }
}
