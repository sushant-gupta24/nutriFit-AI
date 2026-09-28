import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'

export function ProtectedRoute() {
  const { user, loading, configured } = useAuth()
  const location = useLocation()

  if (loading) return <div className="screen-state"><span className="spinner" /><p>Checking your session…</p></div>
  if (!configured) return <Navigate to="/login" replace state={{ from: location, setupRequired: true }} />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return <Outlet />
}
