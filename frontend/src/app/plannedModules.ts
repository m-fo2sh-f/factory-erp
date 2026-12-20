export interface PlannedModuleConfig {
  path: string
  title: string
  description: string
  plannedItems: string[]
}

export const PLANNED_MODULES: PlannedModuleConfig[] = [
  {
    path: '/returns',
    title: 'المرتجعات والتوالف',
    description: 'فواتير مرتجع التجار والموردين وإدارة مخزن الفرز التاني والتوالف',
    plannedItems: [
      'فصل البضاعة الراجعة السليمة عن المعيوبة والفرز التاني',
      'تنبيه بآخر سعر تم البيع به للتاجر مع خيار رد نقدي أو تنزيل من الحساب',
      'إصلاح التوالف وإعادتها للمخزن السليم أو بيعها كفرز تاني',
    ],
  },
  {
    path: '/expenses',
    title: 'المصروفات اليومية والرواتب',
    description: 'تسجيل مصاريف التشغيل والعمالة والكهرباء والإيجار والنثريات',
    plannedItems: [
      'تسجيل الرواتب والمصروفات اليومية بالتاريخ والتصنيف',
      'تسميع المصروفات مباشرة في صافي ربح صفحة الإحصائيات',
    ],
  },
]
