export interface FactorySettings {
  id: number
  factory_name: string
  subtitle: string | null
  management_line?: string | null
  phones: string | null
  address: string | null
  invoice_footer_notes: string | null
  period_closed_through?: string | null
  app_version?: string
}

export interface UpdateFactorySettingsPayload {
  factory_name: string
  subtitle: string | null
  management_line?: string | null
  phones: string | null
  address: string | null
  invoice_footer_notes: string | null
  period_closed_through?: string | null
}
