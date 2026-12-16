import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { Loading } from './States';

/** Redirects to /login when signed out; with adminOnly, non-admins go back to the dashboard. */
export default function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading, isAdmin } = useAuth();
  const location = useLocation();
  if (loading) return <Loading label="Restoring session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (adminOnly && !isAdmin) return <Navigate to="/" replace />;
  return children;
}
