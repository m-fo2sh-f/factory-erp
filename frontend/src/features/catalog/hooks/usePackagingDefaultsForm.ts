import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { extractApiErrorMessage, extractApiFieldErrors } from '../../../shared/api/client'
import type { FormStatusMessage } from '../../../shared/types/forms'
import { focusFirstFieldError } from '../../../shared/utils/focusFirstError'
import { formatQty } from '../../../shared/utils/formatters'
import { isPositiveQty } from '../../../shared/utils/validation'
import { useAuth } from '../../auth/hooks/useAuth'
import { syncItemPackagingRequest } from '../api/catalogApi'
import { ITEM_SHORT_UNIT_LABELS, type CatalogItem } from '../types'

export interface PackagingRow {
  supply_item_id: string
  supply_item_label: string
  qty_per_piece: string
}

export function usePackagingDefaultsForm(
  finishedItem: CatalogItem,
  onSaved: () => void,
) {
  const queryClient = useQueryClient()
  const { factoryKey } = useAuth()
  const initialRows: PackagingRow[] = (finishedItem.packaging_defaults ?? []).map((entry) => ({
    supply_item_id: String(entry.supply_item_id),
    supply_item_label: `${entry.supply_item_name ?? 'مستلزم'}${
      entry.supply_item_unit ? ` (${ITEM_SHORT_UNIT_LABELS[entry.supply_item_unit]})` : ''
    }`,
    qty_per_piece: formatQty(entry.qty_per_piece).replace(/,/g, ''),
  }))

  const [rows, setRows] = useState<PackagingRow[]>(initialRows)
  const [status, setStatus] = useState<FormStatusMessage>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const hasUnsavedChanges = JSON.stringify(rows.map((r) => [r.supply_item_id, r.qty_per_piece])) !==
    JSON.stringify(initialRows.map((r) => [r.supply_item_id, r.qty_per_piece]))

  const resolveErrorId = (key: string): string | null => {
    const m = /^items\.(\d+)\.(\w+)$/.exec(key)
    if (!m) return null
    return m[2] === 'supply_item_id' ? `packaging_supply_${m[1]}` : `packaging_qty_${m[1]}`
  }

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
      setFieldErrors({})
      await queryClient.invalidateQueries({ queryKey: ['items', factoryKey] })
      onSaved()
    },
    onError: (error) => {
      const extracted = extractApiFieldErrors(error)
      setFieldErrors(extracted)
      if (Object.keys(extracted).length > 0) focusFirstFieldError(extracted, resolveErrorId)
      setStatus({
        type: 'error',
        text: extractApiErrorMessage(error, 'تعذر حفظ مستلزمات التغليف'),
      })
    },
  })

  const addRow = () => {
    setRows((prev) => [...prev, { supply_item_id: '', supply_item_label: '', qty_per_piece: '1' }])
  }

  const updateRow = (index: number, patch: Partial<PackagingRow>) => {
    setRows((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)))
    setFieldErrors((prev) => {
      const next = { ...prev }
      delete next[`items.${index}.supply_item_id`]
      delete next[`items.${index}.qty_per_piece`]
      return next
    })
  }

  const removeRow = (index: number) => {
    setRows((prev) => prev.filter((_, idx) => idx !== index))
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setStatus(null)
    setFieldErrors({})
    const errs: Record<string, string> = {}
    const seen = new Set<string>()
    rows.forEach((row, idx) => {
      if (!row.supply_item_id) {
        errs[`items.${idx}.supply_item_id`] = 'يرجى اختيار صنف التغليف أو حذف السطر الفارغ'
      } else if (seen.has(row.supply_item_id)) {
        errs[`items.${idx}.supply_item_id`] = 'لا يمكن تكرار نفس صنف التغليف مرتين'
      } else {
        seen.add(row.supply_item_id)
      }
      if (!isPositiveQty(row.qty_per_piece)) {
        errs[`items.${idx}.qty_per_piece`] = 'الكمية لكل قطعة يجب أن تكون أكبر من صفر'
      }
    })
    const first = Object.values(errs)[0]
    if (first) {
      setFieldErrors(errs)
      setStatus({ type: 'error', text: first })
      focusFirstFieldError(errs, resolveErrorId)
      return
    }
    mutation.mutate()
  }

  return {
    rows,
    status,
    fieldErrors,
    hasUnsavedChanges,
    isSaving: mutation.isPending,
    addRow,
    updateRow,
    removeRow,
    handleSubmit,
  }
}
