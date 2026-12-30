import { useState, useEffect } from 'react';
import { Lock, Unlock, ExternalLink, X, ShieldCheck } from 'lucide-react';
import { hubApi } from '../api/endpoints.js';
import { useAuth } from '../hooks/useAuth.jsx';

export const PinModal = ({ open, onClose }) => {
  const { user } = useAuth();
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);
  const [loading, setLoading] = useState(false);
  const [unlockedLinks, setUnlockedLinks] = useState(null);
  const [author, setAuthor] = useState('');

  useEffect(() => {
    if (!open) {
      setPin('');
      setError('');
      setUnlockedLinks(null);
      setAuthor('');
      setLoading(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const payload = user ? { pin } : { pin, username: username.trim() };
      const res = await hubApi.verifyPin(payload);
      setUnlockedLinks(res.links || []);
      setAuthor(res.author || user?.username || '');
    } catch (err) {
      setError(err.message || 'Incorrect PIN');
      setShake(true);
      setTimeout(() => setShake(false), 380);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`w-full max-w-md rounded-2xl bg-base-100 border border-base-300 shadow-2xl overflow-hidden ${
          shake ? 'animate-shake' : ''
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-base-200">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${unlockedLinks ? 'bg-success/15 text-success' : 'bg-error/10 text-error'}`}>
              {unlockedLinks ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">
                {unlockedLinks ? `${author}'s Private Vault` : 'Protected Vault'}
              </h3>
              <p className="text-xs text-base-content/55">
                {unlockedLinks ? `${unlockedLinks.length} private link(s) unlocked` : 'Enter your PIN to view private bookmarks'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-circle btn-sm" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          {!unlockedLinks ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {!user && (
                <label className="form-control w-full">
                  <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1.5">
                    Username
                  </span>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Your account username"
                    className="input input-bordered w-full text-sm"
                    autoComplete="username"
                  />
                </label>
              )}

              <label className="form-control w-full">
                <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1.5">
                  Security PIN
                </span>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  maxLength={8}
                  minLength={4}
                  required
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="input input-bordered w-full text-center font-mono text-2xl tracking-[0.5em]"
                />
              </label>

              {error && (
                <div role="alert" className="alert alert-error py-2.5 text-xs rounded-xl">
                  <span>{error}</span>
                </div>
              )}

              <button type="submit" disabled={loading || pin.length < 4} className="btn btn-error text-white w-full gap-2">
                {loading ? <span className="loading loading-spinner loading-xs" /> : <Unlock className="w-4 h-4" />}
                Unlock Vault
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              {unlockedLinks.length === 0 ? (
                <div className="text-center py-8 text-sm text-base-content/55">
                  <ShieldCheck className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  No PIN-protected bookmarks saved yet.
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                  {unlockedLinks.map((bm) => (
                    <a
                      key={bm.id}
                      href={bm.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-3 p-3 rounded-xl bg-base-200/60 hover:bg-base-200 border border-base-300/60 transition-colors group"
                    >
                      <img
                        src={bm.icon || '/icons/icon-192.png'}
                        alt=""
                        className="w-7 h-7 rounded-lg object-contain bg-base-100 p-0.5 shrink-0"
                        onError={(e) => {
                          e.currentTarget.src = '/icons/icon-192.png';
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-sm truncate group-hover:text-primary transition-colors">
                          {bm.title || bm.url}
                        </div>
                        <div className="text-[11px] text-base-content/50 truncate">{bm.url}</div>
                      </div>
                      <ExternalLink className="w-4 h-4 opacity-40 group-hover:opacity-100 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
              <button type="button" onClick={onClose} className="btn btn-neutral btn-sm w-full mt-2">
                Lock &amp; Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PinModal;
