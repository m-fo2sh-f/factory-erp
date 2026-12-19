export interface FactorySettings {
  id: number
  factory_name: string
  subtitle: string | null
  phones: string | null
  address: string | null
  invoice_footer_notes: string | null
}

export interface UpdateFactorySettingsPayload {
  factory_name: string
  subtitle: string | null
  phones: string | null
  address: string | null
  invoice_footer_notes: string | null
}
