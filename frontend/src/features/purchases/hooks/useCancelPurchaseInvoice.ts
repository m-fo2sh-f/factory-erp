import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { createIdempotencyKey, extractApiErrorMessage } from '../../../shared/api/client'
import { useAuth } from '../../auth/hooks/useAuth'
import { cancelPurchaseInvoiceRequest } from '../api/purchasesApi'
import type { PurchaseInvoice } from '../types'
import { invalidatePurchaseCaches } from '../utils/purchaseCache'

export function useCancelPurchaseInvoice(onCancelled: (invoice: PurchaseInvoice) => void) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const [cancelError, setCancelError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: (id: number) => cancelPurchaseInvoiceRequest(id, createIdempotencyKey()),
    onSuccess: async (cancelled) => {
      await invalidatePurchaseCaches(queryClient, factoryKey)
      setCancelError(null)
      onCancelled(cancelled)
    },
    onError: (error) => {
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
