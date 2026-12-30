import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.jsx';
import { PageLoader } from './Skeletons.jsx';
import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';

export const ProtectedRoute = ({ children, requireAdmin = false }) => {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <PageLoader />;
  if (!user) {
    return (
      <Navigate
        to="/login"
        state={{ from: `${location.pathname}${location.search}` }}
        replace
      />
    );
  }

  if (requireAdmin && user.role !== 'admin') {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-base-200/40">
        <div className="card bg-base-100 border border-base-300 shadow-lg max-w-sm w-full p-6 text-center space-y-3 rounded-2xl">
          <div className="w-12 h-12 rounded-2xl bg-error/10 text-error flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold">Admins Only</h1>
          <p className="text-sm text-base-content/60">You don't have permission to access the admin control center.</p>
          <Link to="/dashboard" className="btn btn-primary btn-sm mt-2">
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return children;
};

export default ProtectedRoute;
