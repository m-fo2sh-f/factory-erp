import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { extractApiErrorMessage } from '../../../shared/api/client'
import { useAuth } from './useAuth'
import { useFactoriesQuery } from './useFactoriesQuery'

export function useLoginForm() {
  const { factoryKey, selectFactory, login } = useAuth()
  const { factories, isConnectionError } = useFactoriesQuery()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)

  const loginMutation = useMutation({
    mutationFn: login,
  })

  const errorMessage =
    validationError ??
    (loginMutation.isError
      ? extractApiErrorMessage(loginMutation.error, 'تعذر تسجيل الدخول، تأكد من البيانات')
      : null)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setValidationError(null)
    loginMutation.reset()

    if (!username.trim()) {
      setValidationError('يرجى إدخال اسم المستخدم')
      return
    }

    if (!password) {
      setValidationError('يرجى إدخال كلمة المرور')
      return
    }

    loginMutation.mutate({
      username: username.trim(),
      password,
      device_name: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 80) : 'web',
    })
  }

  return {
    factories,
    isConnectionError,
    factoryKey,
    selectFactory,
    username,
    setUsername,
    password,
    setPassword,
    errorMessage,
    isSubmitting: loginMutation.isPending,
    handleSubmit,
  }
}
