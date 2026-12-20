import { useState } from 'react'
import { FilterTabs } from '../../../shared/components/FilterTabs'
import { ModulePlaceholder } from '../../../shared/components/ModulePlaceholder'
import { PageHeader } from '../../../shared/components/PageHeader'
import { PurchasesSection } from '../../purchases/components/PurchasesSection'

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

      {activeTab === 'purchases' ? (
        <PurchasesSection />
      ) : (
        <ModulePlaceholder
          title="فواتير التجار (مبيعات)"
          description="شاشة فواتير البيع بالدستة والقطعة وحساب الأرصدة وتكلفة البضاعة المباعة."
          plannedItems={[
            'اختيار التاجر وإظهار آخر سعر باع به المصنع لنفس الموديل تلقائياً',
            'إدخال عدد الطرود وكسور الدستة مثل 7.5 دستة والخصم والمدفوع الآن',
            'خصم تلقائي من دفعات المخزن السليم أو الفرز التاني مع منع البيع بالسالب',
          ]}
        />
      )}
    </div>
  )
}
