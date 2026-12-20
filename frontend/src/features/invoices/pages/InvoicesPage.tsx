import { useState } from 'react'
import { FilterTabs } from '../../../shared/components/FilterTabs'
import { PageHeader } from '../../../shared/components/PageHeader'
import { PurchasesSection } from '../../purchases/components/PurchasesSection'
import { SalesSection } from '../../sales/components/SalesSection'

type InvoiceTab = 'purchases' | 'sales'

export function InvoicesPage() {
  const [activeTab, setActiveTab] = useState<InvoiceTab>('purchases')

  return (
    <div className="space-y-5">
      <PageHeader
        title="الفواتير (موردين وتجار)"
        description="تسجيل فواتير شراء القماش والمستلزمات من الموردين وفواتير بيع الملابس الجاهزة للتجار."
      />

      <FilterTabs
        ariaLabel="نوع الفواتير"
        active={activeTab}
        onChange={setActiveTab}
        options={[
          { value: 'purchases', label: 'فواتير الموردين (مشتريات)' },
          { value: 'sales', label: 'فواتير التجار (مبيعات)' },
        ]}
      />

      {activeTab === 'purchases' ? <PurchasesSection /> : <SalesSection />}
    </div>
  )
}
