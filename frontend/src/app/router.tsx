import { Navigate, Route, Routes } from 'react-router-dom'
import { GuestRoute, ProtectedRoute } from '../features/auth/components/RouteGuards'
import { LoginPage } from '../features/auth/pages/LoginPage'
import { InventoryPage } from '../features/catalog/pages/InventoryPage'
import { DashboardPage } from '../features/dashboard/pages/DashboardPage'
import { InvoicesPage } from '../features/invoices/pages/InvoicesPage'
import { PartiesPage } from '../features/parties/pages/PartiesPage'
import { SettingsPage } from '../features/settings/pages/SettingsPage'
import { ModulePlaceholder } from '../shared/components/ModulePlaceholder'
import { FactoryLayout } from './layout/FactoryLayout'
import { PLANNED_MODULES } from './plannedModules'

export function AppRouter() {
  return (
    <Routes>
      <Route element={<GuestRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<FactoryLayout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/parties" element={<PartiesPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/invoices" element={<InvoicesPage />} />
          {PLANNED_MODULES.map((mod) => (
            <Route
              key={mod.path}
              path={mod.path}
              element={
                <ModulePlaceholder
                  title={mod.title}
                  description={mod.description}
                  plannedItems={mod.plannedItems}
                />
              }
            />
          ))}
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
