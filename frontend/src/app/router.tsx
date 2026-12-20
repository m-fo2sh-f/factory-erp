import { Navigate, Route, Routes } from 'react-router-dom'
import { GuestRoute, ProtectedRoute } from '../features/auth/components/RouteGuards'
import { LoginPage } from '../features/auth/pages/LoginPage'
import { InventoryPage } from '../features/catalog/pages/InventoryPage'
import { DashboardPage } from '../features/dashboard/pages/DashboardPage'
import { ExpensesPage } from '../features/expenses/pages/ExpensesPage'
import { InvoicesPage } from '../features/invoices/pages/InvoicesPage'
import { PartiesPage } from '../features/parties/pages/PartiesPage'
import { ReturnsPage } from '../features/returns/pages/ReturnsPage'
import { SettingsPage } from '../features/settings/pages/SettingsPage'
import { FactoryLayout } from './layout/FactoryLayout'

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
          <Route path="/returns" element={<ReturnsPage />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
