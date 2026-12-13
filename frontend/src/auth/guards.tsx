import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';

/** Pages that need a login. The visitor comes back to where they were after logging in. */
export function ProtectedRoute() {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Pages only an ADMIN may open. The server enforces this too; this only hides the UI. */
export function AdminRoute() {
  const { user } = useAuth();
  if (user?.role !== 'ADMIN') return <Navigate to="/" replace />;
  return <Outlet />;
}

/** Login and register: pointless once logged in. */
export function GuestRoute() {
  const { user } = useAuth();
  const location = useLocation();
  // Go back to the page the visitor first asked for (set by ProtectedRoute), else the events page.
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  if (user) return <Navigate to={from} replace />;
  return <Outlet />;
}
