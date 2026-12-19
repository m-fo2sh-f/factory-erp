import { useState } from 'react'
import { ArrowLeftRight, Building2, LogOut, Menu, X, type LucideIcon } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import type { FactoryKey } from '../api/types'

export interface AppNavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

interface AppShellProps {
  factoryKey: FactoryKey
  factoryTitle: string
  userName: string
  navItems: AppNavItem[]
  onSwitchFactory: (target: FactoryKey) => void
  onLogout: () => void
}

function SidebarNav({
  navItems,
  onNavigate,
}: {
  navItems: AppNavItem[]
  onNavigate?: () => void
}) {
  return (
    <nav className="space-y-1 px-3 py-4" aria-label="القائمة الرئيسية">
      {navItems.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-[#1E3A5F] text-white'
                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            }`
          }
        >
          <Icon className="h-4 w-4 shrink-0" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}

function SidebarFooterActions({
  otherFactoryLabel,
  onSwitch,
  onLogout,
}: {
  otherFactoryLabel: string
  onSwitch: () => void
  onLogout: () => void
}) {
  return (
    <div className="space-y-2 border-t border-slate-200 p-3">
      <button
        type="button"
        onClick={onSwitch}
        className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100"
      >
        <ArrowLeftRight className="h-3.5 w-3.5" />
        <span>{otherFactoryLabel}</span>
      </button>
      <button
        type="button"
        onClick={onLogout}
        className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-red-700"
      >
        <LogOut className="h-4 w-4" />
        <span>تسجيل الخروج</span>
      </button>
    </div>
  )
}

export function AppShell({
  factoryKey,
  factoryTitle,
  userName,
  navItems,
  onSwitchFactory,
  onLogout,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const isFactoryOne = factoryKey === 'factory_1'
  const otherFactory: FactoryKey = isFactoryOne ? 'factory_2' : 'factory_1'
  const otherFactoryLabel = isFactoryOne ? 'التبديل للمصنع الثاني' : 'التبديل للمصنع الأول'
  const factoryIndexLabel = isFactoryOne ? 'مصنع 1' : 'مصنع 2'

  const topAccentClass = isFactoryOne ? 'border-t-4 border-t-[#1E3A5F]' : 'border-t-4 border-t-amber-700'
  const badgeClass = isFactoryOne
    ? 'border-sky-200 bg-sky-50 text-sky-900'
    : 'border-amber-200 bg-amber-50 text-amber-900'

  return (
    <div className="min-h-screen bg-[#F6F7F5] text-slate-900 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-l border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white ${
                isFactoryOne ? 'bg-[#1E3A5F]' : 'bg-amber-700'
              }`}
            >
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">{factoryTitle}</p>
              <p className="truncate text-xs text-slate-500">{factoryIndexLabel} — نظام الإدارة</p>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <SidebarNav navItems={navItems} />
        </div>

        <SidebarFooterActions
          otherFactoryLabel={otherFactoryLabel}
          onSwitch={() => onSwitchFactory(otherFactory)}
          onLogout={onLogout}
        />
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-lg">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="min-w-0 truncate text-sm font-bold text-slate-900">
                {factoryIndexLabel} — {factoryTitle}
              </span>
              <button
                type="button"
                aria-label="إغلاق القائمة"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <SidebarNav navItems={navItems} onNavigate={() => setMobileMenuOpen(false)} />
            </div>
            <SidebarFooterActions
              otherFactoryLabel={otherFactoryLabel}
              onSwitch={() => {
                setMobileMenuOpen(false)
                onSwitchFactory(otherFactory)
              }}
              onLogout={() => {
                setMobileMenuOpen(false)
                onLogout()
              }}
            />
          </aside>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={`sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 lg:px-8 ${topAccentClass}`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="فتح القائمة"
              onClick={() => setMobileMenuOpen(true)}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div
              className={`inline-flex min-w-0 items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${badgeClass}`}
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-current" />
              <span className="truncate">
                {factoryIndexLabel} — {factoryTitle}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3 text-sm text-slate-700">
            <span className="hidden sm:inline">مرحباً، {userName}</span>
            <button
              type="button"
              onClick={() => onSwitchFactory(otherFactory)}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 sm:inline-flex"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>{otherFactoryLabel}</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
