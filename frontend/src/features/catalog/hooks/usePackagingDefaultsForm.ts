import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type FormEvent } from 'react'
import { extractApiErrorMessage } from '../../../shared/api/client'
import type { FormStatusMessage } from '../../../shared/types/forms'
import { formatQty } from '../../../shared/utils/formatters'
import { isPositiveQty } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { syncItemPackagingRequest } from '../api/catalogApi'
import { ITEM_UNIT_LABELS, type CatalogItem, type ItemUnit } from '../types'
import { useItemsQuery } from './useItemsQuery'

export interface PackagingRow {
  supply_item_id: string
  qty_per_piece: string
}

export interface PackagingSupplyOption {
  id: number
  label: string
}

export function usePackagingDefaultsForm(
  finishedItem: CatalogItem,
  onSaved: () => void,
) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const suppliesQuery = useItemsQuery({ type: 'supply', per_page: 100 })

  const [rows, setRows] = useState<PackagingRow[]>(() =>
    (finishedItem.packaging_defaults ?? []).map((entry) => ({
      supply_item_id: String(entry.supply_item_id),
      qty_per_piece: formatQty(entry.qty_per_piece).replace(/,/g, ''),
    })),
  )
  const [status, setStatus] = useState<FormStatusMessage>(null)

  const supplyOptions = useMemo<PackagingSupplyOption[]>(() => {
    const fetched = suppliesQuery.data?.data ?? []
    const linkedIds = new Set(
      (finishedItem.packaging_defaults ?? []).map((entry) => entry.supply_item_id),
    )

    const options = fetched
      .filter((sup) => sup.is_active || linkedIds.has(sup.id))
      .map((sup) => ({
        id: sup.id,
        label: `${sup.name} — ${ITEM_UNIT_LABELS[sup.unit]}${sup.is_active ? '' : ' (موقوف)'}`,
      }))

    for (const linked of finishedItem.packaging_defaults ?? []) {
      if (!options.some((opt) => opt.id === linked.supply_item_id)) {
        const unitLabel = linked.supply_item_unit
          ? ITEM_UNIT_LABELS[linked.supply_item_unit as ItemUnit]
          : ''
        options.push({
          id: linked.supply_item_id,
          label: `${linked.supply_item_name ?? 'مستلزم سابق'}${unitLabel ? ` — ${unitLabel}` : ''} (موقوف)`,
        })
      }
    }

    return options
  }, [finishedItem.packaging_defaults, suppliesQuery.data])

  const mutation = useMutation({
    mutationFn: () =>
      syncItemPackagingRequest(
        finishedItem.id,
        rows.map((row) => ({
          supply_item_id: Number(row.supply_item_id),
          qty_per_piece: row.qty_per_piece.trim(),
        })),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['items', factoryKey] })
      onSaved()
    },
    onError: (error) => {
      setStatus({
        type: 'error',
        text: extractApiErrorMessage(error, 'تعذر حفظ مستلزمات التغليف'),
      })
    },
  })

  const addRow = () => {
    setRows((prev) => [...prev, { supply_item_id: '', qty_per_piece: '1' }])
  }

  const updateRow = (index: number, patch: Partial<PackagingRow>) => {
    setRows((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)))
  }

  const removeRow = (index: number) => {
    setRows((prev) => prev.filter((_, idx) => idx !== index))
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setStatus(null)

    const seen = new Set<string>()
    for (const row of rows) {
      if (!row.supply_item_id) {
        setStatus({ type: 'error', text: 'يرجى اختيار صنف التغليف في كل سطر أو حذف السطر الفارغ' })
        return
      }
      if (seen.has(row.supply_item_id)) {
        setStatus({ type: 'error', text: 'لا يمكن تكرار نفس صنف التغليف مرتين' })
        return
      }
      seen.add(row.supply_item_id)

      if (!isPositiveQty(row.qty_per_piece)) {
        setStatus({ type: 'error', text: 'الكمية لكل قطعة يجب أن تكون أكبر من صفر' })
        return
      }
    }

    mutation.mutate()
  }

  return {
    rows,
    supplyOptions,
    isLoadingSupplies: suppliesQuery.isLoading,
    isSuppliesError: suppliesQuery.isError,
    status,
    isSaving: mutation.isPending,
    addRow,
    updateRow,
    removeRow,
    handleSubmit,
  }
}
