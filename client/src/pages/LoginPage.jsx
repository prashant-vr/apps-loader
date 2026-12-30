import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { LogIn, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import AppLogo from '../components/AppLogo.jsx';
import { authApi } from '../api/endpoints.js';
import { useAuth } from '../hooks/useAuth.jsx';

const LoginPage = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const rawFrom = location.state?.from;
  const redirectTo =
    typeof rawFrom === 'string' && rawFrom.startsWith('/') && !rawFrom.startsWith('//')
      ? rawFrom
      : '/dashboard';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await authApi.login({ username: username.trim(), password });
      setUser(res.user);
      toast.success(`Welcome back, ${res.user.username}!`);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-base-200/50">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-3">
          <Link to="/" className="inline-flex">
            <AppLogo size="lg" />
          </Link>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Sign in to your account</h1>
            <p className="text-sm text-base-content/60 mt-1">Manage your hosted apps, studio fiddles, and vault.</p>
          </div>
        </div>

        <div className="card bg-base-100 border border-base-300/80 shadow-xl rounded-2xl">
          <form onSubmit={handleSubmit} className="card-body p-6 sm:p-8 space-y-4">
            {error && (
              <div role="alert" className="alert alert-error py-2.5 text-sm rounded-xl">
                <span>{error}</span>
              </div>
            )}

            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/65 mb-1.5">
                Username
              </span>
              <input
                type="text"
                required
                autoFocus
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="input input-bordered w-full"
              />
            </label>

            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/65 mb-1.5">
                Password
              </span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="input input-bordered w-full"
              />
            </label>

            <button type="submit" disabled={loading} className="btn btn-primary w-full gap-2 mt-2">
              {loading ? <span className="loading loading-spinner loading-xs" /> : <LogIn className="w-4 h-4" />}
              Sign In
            </button>

            <div className="text-center text-sm text-base-content/65 pt-2">
              Don&apos;t have an account?{' '}
              <Link to="/register" className="link link-primary font-semibold">
                Create one
              </Link>
            </div>
          </form>
        </div>

        <div className="text-center">
          <Link to="/" className="btn btn-ghost btn-sm gap-1.5 text-base-content/60">
            <ArrowLeft className="w-4 h-4" /> Back to Hub
          </Link>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
