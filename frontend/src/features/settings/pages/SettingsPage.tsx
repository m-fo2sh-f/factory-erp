import { PageHeader } from '../../../shared/components/PageHeader'
import { useAuth } from '../../auth/hooks/useAuth'
import { ActiveSessionsPanel } from '../components/ActiveSessionsPanel'
import { FactoryInfoForm } from '../components/FactoryInfoForm'
import { InvoiceHeaderPreview } from '../components/InvoiceHeaderPreview'
import { PasswordForm } from '../components/PasswordForm'
import { useFactoryInfoForm } from '../hooks/useFactoryInfoForm'
import { usePasswordForm } from '../hooks/usePasswordForm'
import type { FactorySettings } from '../types'

function FactoryInfoSection({
  initialSettings,
  onSettingsUpdated,
}: {
  initialSettings: FactorySettings | null
  onSettingsUpdated: (updated: FactorySettings) => void
}) {
  const vm = useFactoryInfoForm(initialSettings, onSettingsUpdated)

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      <div className="xl:col-span-2">
        <FactoryInfoForm
          factoryName={vm.factoryName}
          onFactoryNameChange={vm.setFactoryName}
          subtitle={vm.subtitle}
          onSubtitleChange={vm.setSubtitle}
          managementLine={vm.managementLine}
          onManagementLineChange={vm.setManagementLine}
          phones={vm.phones}
          onPhonesChange={vm.setPhones}
          address={vm.address}
          onAddressChange={vm.setAddress}
          footerNotes={vm.footerNotes}
          onFooterNotesChange={vm.setFooterNotes}
          periodClosedThrough={vm.periodClosedThrough}
          onPeriodClosedThroughChange={vm.setPeriodClosedThrough}
          status={vm.status}
          isSaving={vm.isSaving}
          onSubmit={vm.handleSubmit}
        />
      </div>

      <div>
        <InvoiceHeaderPreview
          factoryName={vm.factoryName}
          subtitle={vm.subtitle}
          managementLine={vm.managementLine}
          address={vm.address}
          phones={vm.phones}
          footerNotes={vm.footerNotes}
        />
      </div>
    </div>
  )
}

export function SettingsPage() {
  const { factoryKey, settings, updateSettingsState } = useAuth()
  const passwordVm = usePasswordForm()

  return (
    <div className="space-y-6">
      <PageHeader
        title="إعدادات المصنع"
        description={`تعديل اسم المصنع وبيانات الفاتورة المطبوعة وإقفال الفترة وكلمة المرور بشكل مستقل. (الإصدار ${settings?.app_version ?? '1.1.0'})`}
      />

      <FactoryInfoSection
        key={`${factoryKey}-${settings?.id ?? 'default'}`}
        initialSettings={settings}
        onSettingsUpdated={updateSettingsState}
      />

      <PasswordForm
        currentPassword={passwordVm.currentPassword}
        onCurrentPasswordChange={passwordVm.setCurrentPassword}
        newPassword={passwordVm.newPassword}
        onNewPasswordChange={passwordVm.setNewPassword}
        confirmPassword={passwordVm.confirmPassword}
        onConfirmPasswordChange={passwordVm.setConfirmPassword}
        status={passwordVm.status}
        isSaving={passwordVm.isSaving}
        onSubmit={passwordVm.handleSubmit}
      />

      <ActiveSessionsPanel />
    </div>
  )
}
