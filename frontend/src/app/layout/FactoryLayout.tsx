import {
  BarChart3,
  FileText,
  Package,
  Receipt,
  RotateCcw,
  Settings,
  Users,
} from 'lucide-react'
import { useAuth } from '../../features/auth/hooks/useAuth'
import { AppShell, type AppNavItem } from '../../shared/components/AppShell'

const FACTORY_NAV_ITEMS: AppNavItem[] = [
  { to: '/', label: 'الرئيسية والإحصائيات', icon: BarChart3, end: true },
  { to: '/invoices', label: 'الفواتير', icon: FileText },
  { to: '/parties', label: 'التجار والموردون', icon: Users },
  { to: '/inventory', label: 'المخزن والتشغيل', icon: Package },
  { to: '/returns', label: 'المرتجعات والتوالف', icon: RotateCcw },
  { to: '/expenses', label: 'المصروفات اليومية', icon: Receipt },
  { to: '/settings', label: 'إعدادات المصنع', icon: Settings },
]

export function FactoryLayout() {
  const { factoryKey, settings, user, selectFactory, logout } = useAuth()

  const factoryTitle =
    settings?.factory_name ?? (factoryKey === 'factory_1' ? 'المصنع الأول' : 'المصنع الثاني')

  return (
    <AppShell
      factoryKey={factoryKey}
      factoryTitle={factoryTitle}
      userName={user?.name ?? 'صاحب المصنع'}
      navItems={FACTORY_NAV_ITEMS}
      onSwitchFactory={selectFactory}
      onLogout={() => void logout()}
    />
  )
}
