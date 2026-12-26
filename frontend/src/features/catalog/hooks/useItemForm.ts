import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type FormEvent } from 'react'
import { createIdempotencyKey, extractApiErrorMessage } from '../../../shared/api/client'
import type { FormStatusMessage } from '../../../shared/types/forms'
import { formatQty } from '../../../shared/utils/formatters'
import {
  isNonNegativeMoney,
  isNonNegativeQty,
  isZeroDecimalString,
} from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { createItemRequest, updateItemRequest } from '../api/catalogApi'
import type { CatalogItem, ItemType, ItemUnit } from '../types'

const DEFAULT_UNIT_BY_TYPE: Record<ItemType, ItemUnit> = {
  fabric: 'kg',
  supply: 'piece',
  finished: 'piece',
}

export function useItemForm(
  defaultType: ItemType,
  editingItem: CatalogItem | null,
  onSuccess: () => void,
) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()

  const hasStock = editingItem
    ? !isZeroDecimalString(editingItem.current_stock) ||
      !isZeroDecimalString(editingItem.damaged_stock)
    : false

  const [code, setCode] = useState(editingItem?.code ?? '')
  const [name, setName] = useState(editingItem?.name ?? '')
  const [type, setType] = useState<ItemType>(editingItem?.type ?? defaultType)
  const [unit, setUnit] = useState<ItemUnit>(
    editingItem?.unit ?? DEFAULT_UNIT_BY_TYPE[defaultType],
  )
  const [description, setDescription] = useState(editingItem?.description ?? '')
  const [minStock, setMinStock] = useState(
    editingItem && !isZeroDecimalString(editingItem.min_stock)
      ? formatQty(editingItem.min_stock).replace(/,/g, '')
      : '',
  )
  const [defaultCostPrice, setDefaultCostPrice] = useState(
    editingItem && !isZeroDecimalString(editingItem.default_cost_price)
      ? editingItem.default_cost_price
      : '',
  )
  const [defaultSalePrice, setDefaultSalePrice] = useState(editingItem?.default_sale_price ?? '')
  const [isActive, setIsActive] = useState(editingItem?.is_active ?? true)
  const [status, setStatus] = useState<FormStatusMessage>(null)
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null)

  const handleTypeChange = (nextType: ItemType) => {
    setType(nextType)
    if (!editingItem) {
      setUnit(DEFAULT_UNIT_BY_TYPE[nextType])
    } else if (nextType === 'finished' && !hasStock) {
      setUnit('piece')
    }
    if (nextType !== 'finished') {
      setDefaultSalePrice('')
    }
  }

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        code: code.trim() || null,
        name: name.trim(),
        type,
        unit,
        description: description.trim() || null,
        min_stock: minStock.trim() || '0.000',
        default_cost_price: defaultCostPrice.trim() || '0.00',
        default_sale_price:
          type === 'finished' ? defaultSalePrice.trim() || null : null,
        is_active: isActive,
      }
      const sig = JSON.stringify({ id: editingItem?.id ?? null, ...payload })
      const key = submitKeyRef.current?.sig === sig ? submitKeyRef.current.key : createIdempotencyKey()
      submitKeyRef.current = { sig, key }

      return editingItem
        ? updateItemRequest(editingItem.id, payload, key)
        : createItemRequest(payload, key)
    },
    onSuccess: async () => {
      submitKeyRef.current = null
      await queryClient.invalidateQueries({ queryKey: ['items', factoryKey] })
      onSuccess()
    },
    onError: (error) => {
      const httpStatus = (error as { response?: { status?: number } })?.response?.status
      if (httpStatus && httpStatus >= 400 && httpStatus < 500) submitKeyRef.current = null
      setStatus({
        type: 'error',
        text: extractApiErrorMessage(error, 'تعذر حفظ بيانات الصنف'),
      })
    },
  })

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setStatus(null)

    if (!name.trim()) {
      setStatus({ type: 'error', text: 'يرجى إدخال اسم الصنف' })
      return
    }

    const trimmedMin = minStock.trim()
    if (trimmedMin !== '' && !isNonNegativeQty(trimmedMin)) {
      setStatus({
        type: 'error',
        text: 'حد النواقص يجب أن يكون رقماً موجباً بحد أقصى 3 أرقام عشرية',
      })
      return
    }

    const trimmedCost = defaultCostPrice.trim()
    if (trimmedCost !== '' && !isNonNegativeMoney(trimmedCost)) {
      setStatus({
        type: 'error',
        text: 'السعر أو التكلفة يجب أن يكون رقماً موجباً صحيحاً',
      })
      return
    }

    const trimmedSale = defaultSalePrice.trim()
    if (type === 'finished' && trimmedSale !== '' && !isNonNegativeMoney(trimmedSale)) {
      setStatus({
        type: 'error',
        text: 'سعر البيع الافتراضي يجب أن يكون رقماً موجباً صحيحاً',
      })
      return
    }

    mutation.mutate()
  }

  return {
    code,
    setCode,
    name,
    setName,
    type,
    handleTypeChange,
    unit,
    setUnit,
    description,
    setDescription,
    minStock,
    setMinStock,
    defaultCostPrice,
    setDefaultCostPrice,
    defaultSalePrice,
    setDefaultSalePrice,
    isActive,
    setIsActive,
    hasStock,
    status,
    isSaving: mutation.isPending,
    handleSubmit,
  }
}
