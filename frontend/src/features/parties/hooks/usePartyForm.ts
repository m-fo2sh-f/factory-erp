import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type FormEvent } from 'react'
import { createIdempotencyKey, extractApiErrorMessage } from '../../../shared/api/client'
import type { FormStatusMessage } from '../../../shared/types/forms'
import { isNonNegativeMoney, isZeroDecimalString } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { createPartyRequest, updatePartyRequest } from '../api/partiesApi'
import type {
  OpeningBalanceDirection,
  PartyItem,
  PartyType,
  SupplierCategory,
} from '../types'

function parseInitialOpening(raw: string | undefined): {
  amount: string
  direction: OpeningBalanceDirection
} {
  if (!raw || isZeroDecimalString(raw)) {
    return { amount: '', direction: 'normal' }
  }

  const trimmed = raw.trim()
  if (trimmed.startsWith('-')) {
    return { amount: trimmed.slice(1), direction: 'reverse' }
  }

  return { amount: trimmed, direction: 'normal' }
}

export function usePartyForm(
  defaultType: PartyType,
  editingParty: PartyItem | null,
  onSuccess: () => void,
) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const initialOpening = parseInitialOpening(editingParty?.opening_balance)

  const [name, setName] = useState(editingParty?.name ?? '')
  const [phone, setPhone] = useState(editingParty?.phone ?? '')
  const [address, setAddress] = useState(editingParty?.address ?? '')
  const [type, setType] = useState<PartyType>(editingParty?.type ?? defaultType)
  const [supplierCategory, setSupplierCategory] = useState<SupplierCategory>(
    editingParty?.supplier_category ?? 'fabric',
  )
  const [openingAmount, setOpeningAmount] = useState(initialOpening.amount)
  const [openingDirection, setOpeningDirection] = useState<OpeningBalanceDirection>(
    initialOpening.direction,
  )
  const [notes, setNotes] = useState(editingParty?.notes ?? '')
  const [isActive, setIsActive] = useState(editingParty?.is_active ?? true)
  const [status, setStatus] = useState<FormStatusMessage>(null)
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null)

  const mutation = useMutation({
    mutationFn: () => {
      const trimmedAmount = openingAmount.trim()
      const signedOpening =
        trimmedAmount === '' || isZeroDecimalString(trimmedAmount)
          ? '0.00'
          : openingDirection === 'reverse'
            ? `-${trimmedAmount}`
            : trimmedAmount

      const basePayload = {
        name: name.trim(),
        phone: phone.trim() || null,
        address: address.trim() || null,
        supplier_category: type === 'supplier' ? supplierCategory : null,
        opening_balance: signedOpening,
        notes: notes.trim() || null,
        is_active: isActive,
      }
      const sig = JSON.stringify({ id: editingParty?.id ?? null, type, ...basePayload })
      const key = submitKeyRef.current?.sig === sig ? submitKeyRef.current.key : createIdempotencyKey()
      submitKeyRef.current = { sig, key }

      return editingParty
        ? updatePartyRequest(editingParty.id, basePayload, key)
        : createPartyRequest({ ...basePayload, type }, key)
    },
    onSuccess: async () => {
      submitKeyRef.current = null
      await queryClient.invalidateQueries({ queryKey: ['parties', factoryKey] })
      onSuccess()
    },
    onError: (error) => {
      const httpStatus = (error as { response?: { status?: number } })?.response?.status
      if (httpStatus && httpStatus >= 400 && httpStatus < 500) submitKeyRef.current = null
      setStatus({
        type: 'error',
        text: extractApiErrorMessage(error, 'تعذر حفظ بيانات الحساب'),
      })
    },
  })

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setStatus(null)

    if (!name.trim()) {
      setStatus({ type: 'error', text: 'يرجى إدخال اسم التاجر أو المورد' })
      return
    }

    const trimmedAmount = openingAmount.trim()
    if (trimmedAmount !== '' && !isNonNegativeMoney(trimmedAmount)) {
      setStatus({
        type: 'error',
        text: 'مبلغ رصيد أول المدة يجب أن يكون رقماً موجباً بحد أقصى خانتين عشريتين',
      })
      return
    }

    mutation.mutate()
  }

  return {
    name,
    setName,
    phone,
    setPhone,
    address,
    setAddress,
    type,
    setType,
    supplierCategory,
    setSupplierCategory,
    openingAmount,
    setOpeningAmount,
    openingDirection,
    setOpeningDirection,
    notes,
    setNotes,
    isActive,
    setIsActive,
    status,
    isSaving: mutation.isPending,
    handleSubmit,
  }
}
