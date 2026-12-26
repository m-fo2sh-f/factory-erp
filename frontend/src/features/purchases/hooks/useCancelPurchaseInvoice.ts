import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { createIdempotencyKey, extractApiErrorMessage } from '../../../shared/api/client'
import { useAuth } from '../../auth/hooks/useAuth'
import { cancelPurchaseInvoiceRequest } from '../api/purchasesApi'
import type { PurchaseInvoice } from '../types'
import { invalidatePurchaseCaches } from '../utils/purchaseCache'

export function useCancelPurchaseInvoice(onCancelled: (invoice: PurchaseInvoice) => void) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [cancelError, setCancelError] = useState<string | null>(null)
  const cancelKeysRef = useRef<Map<number, string>>(new Map())

  const mutation = useMutation({
    mutationFn: (id: number) => {
      const existing = cancelKeysRef.current.get(id)
      const key = existing ?? createIdempotencyKey()
      if (!existing) cancelKeysRef.current.set(id, key)
      return cancelPurchaseInvoiceRequest(id, key)
    },
    onSuccess: async (cancelled, id) => {
      cancelKeysRef.current.delete(id)
      await invalidatePurchaseCaches(queryClient, factoryKey)
      setCancelError(null)
      onCancelled(cancelled)
    },
    onError: (error, id) => {
      const status = (error as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) cancelKeysRef.current.delete(id)
      setCancelError(extractApiErrorMessage(error, 'تعذر إلغاء فاتورة الشراء'))
    },
  })

  return {
    cancelInvoice: mutation.mutate,
    isCancelling: mutation.isPending,
    cancelError,
    clearCancelError: () => setCancelError(null),
  }
}
