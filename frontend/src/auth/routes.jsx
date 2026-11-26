import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';

const Loading = () => (
  <div className="flex min-h-screen items-center justify-center text-sm text-gray-500">Loading…</div>
);

/** Wrap protected pages:  <Route element={<ProtectedRoute />}> ...routes... </Route>
 *  Optional role gate:     <Route element={<ProtectedRoute roles={['admin']} />}> */
export function ProtectedRoute({ roles }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Loading />;
  if (status !== 'authenticated') return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}

/** Login/Register pages: bounce already-logged-in users away. */
export function PublicOnlyRoute() {
  const { status } = useAuth();
  if (status === 'loading') return <Loading />;
  if (status === 'authenticated') return <Navigate to="/" replace />;
  return <Outlet />;
}
