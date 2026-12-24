import { useState } from 'react'
import { FilterTabs } from '../../../shared/components/FilterTabs'
import { PageHeader } from '../../../shared/components/PageHeader'
import { PurchasesSection } from '../../purchases/components/PurchasesSection'
import { SalesSection } from '../../sales/components/SalesSection'

type InvoiceTab = 'purchases' | 'sales'

const INVOICE_TAB_KEY = 'tantawi_last_invoice_tab'

export function InvoicesPage() {
  const [activeTab, setActiveTab] = useState<InvoiceTab>(() => {
    try {
      const saved = sessionStorage.getItem(INVOICE_TAB_KEY)
      return saved === 'sales' ? 'sales' : 'purchases'
    } catch {
      return 'purchases'
    }
  })

  const handleChangeTab = (tab: InvoiceTab) => {
    setActiveTab(tab)
    try {
      sessionStorage.setItem(INVOICE_TAB_KEY, tab)
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="الفواتير (موردين وتجار)"
        description="تسجيل فواتير شراء القماش والمستلزمات من الموردين وفواتير بيع الملابس الجاهزة للتجار."
      />

      <FilterTabs
        ariaLabel="نوع الفواتير"
        active={activeTab}
        onChange={handleChangeTab}
        options={[
          { value: 'purchases', label: 'فواتير الموردين (مشتريات)' },
          { value: 'sales', label: 'فواتير التجار (مبيعات)' },
        ]}
      />

      {activeTab === 'purchases' ? <PurchasesSection /> : <SalesSection />}
    </div>
  )
}
