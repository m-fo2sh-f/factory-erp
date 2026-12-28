import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { extractApiErrorMessage } from '../../../shared/api/client'
import type { FormStatusMessage } from '../../../shared/types/forms'
import { updateFactorySettingsRequest } from '../api/settingsApi'
import type { FactorySettings } from '../types'

export function useFactoryInfoForm(
  initialSettings: FactorySettings | null,
  onSettingsUpdated: (updated: FactorySettings) => void,
) {
  const queryClient = useQueryClient()

  const [factoryName, setFactoryName] = useState(initialSettings?.factory_name ?? '')
  const [subtitle, setSubtitle] = useState(initialSettings?.subtitle ?? '')
  const [managementLine, setManagementLine] = useState(initialSettings?.management_line ?? '')
  const [phones, setPhones] = useState(initialSettings?.phones ?? '')
  const [address, setAddress] = useState(initialSettings?.address ?? '')
  const [footerNotes, setFooterNotes] = useState(initialSettings?.invoice_footer_notes ?? '')
  const [periodClosedThrough, setPeriodClosedThrough] = useState(initialSettings?.period_closed_through ?? '')
  const [status, setStatus] = useState<FormStatusMessage>(null)

  const mutation = useMutation({
    mutationFn: updateFactorySettingsRequest,
    onSuccess: async (updated) => {
      onSettingsUpdated(updated)
      await queryClient.invalidateQueries({ queryKey: ['factories-directory'] })
      setStatus({ type: 'success', text: 'تم حفظ بيانات المصنع وتحديث رأس الفواتير بنجاح' })
    },
    onError: (error) => {
      setStatus({
        type: 'error',
        text: extractApiErrorMessage(error, 'تعذر حفظ بيانات المصنع'),
      })
    },
  })

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setStatus(null)

    if (!factoryName.trim()) {
      setStatus({ type: 'error', text: 'يرجى إدخال اسم المصنع' })
      return
    }

    mutation.mutate({
      factory_name: factoryName.trim(),
      subtitle: subtitle.trim() || null,
      management_line: managementLine.trim() || null,
      phones: phones.trim() || null,
      address: address.trim() || null,
      invoice_footer_notes: footerNotes.trim() || null,
      period_closed_through: periodClosedThrough.trim() || null,
    })
  }

  return {
    factoryName,
    setFactoryName,
    subtitle,
    setSubtitle,
    managementLine,
    setManagementLine,
    phones,
    setPhones,
    address,
    setAddress,
    footerNotes,
    setFooterNotes,
    periodClosedThrough,
    setPeriodClosedThrough,
    status,
    isSaving: mutation.isPending,
    handleSubmit,
  }
}
