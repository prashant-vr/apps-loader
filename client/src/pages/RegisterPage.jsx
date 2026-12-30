import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import AppLogo from '../components/AppLogo.jsx';
import { authApi } from '../api/endpoints.js';
import { useAuth } from '../hooks/useAuth.jsx';

const RegisterPage = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { setUser } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await authApi.register({ username: username.trim(), password });
      setUser(res.user);
      if (res.autoApproved) {
        toast.success('Account created! You can start deploying right away.');
      } else {
        toast.info('Account created! Waiting for admin approval before deploying.');
      }
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed');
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
            <h1 className="text-2xl font-extrabold tracking-tight">Create your account</h1>
            <p className="text-sm text-base-content/60 mt-1">Deploy single-page apps and build in the live studio.</p>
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
                minLength={3}
                maxLength={32}
                pattern="[a-zA-Z0-9._-]+"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="3–32 chars (letters, numbers, . _ -)"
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
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="input input-bordered w-full"
              />
            </label>

            <button type="submit" disabled={loading} className="btn btn-primary w-full gap-2 mt-2">
              {loading ? <span className="loading loading-spinner loading-xs" /> : <UserPlus className="w-4 h-4" />}
              Create Account
            </button>

            <div className="text-center text-sm text-base-content/65 pt-2">
              Already have an account?{' '}
              <Link to="/login" className="link link-primary font-semibold">
                Sign in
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

export default RegisterPage;
