import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

function FullScreenLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F7F5] text-sm font-medium text-slate-700">
      جاري تحميل بيانات المصنع...
    </div>
  )
}

export function ProtectedRoute() {
  const { isAuthenticated, isInitializing } = useAuth()

  if (isInitializing) {
    return <FullScreenLoading />
  }

  return isAuthenticated ? <Outlet /> : <Navigate to="/login" replace />
}

export function GuestRoute() {
  const { isAuthenticated, isInitializing } = useAuth()

  if (isInitializing) {
    return <FullScreenLoading />
  }

  return isAuthenticated ? <Navigate to="/" replace /> : <Outlet />
}
