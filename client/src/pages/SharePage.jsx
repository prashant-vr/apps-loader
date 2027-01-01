import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  CheckCircle2,
  ExternalLink,
  Eye,
  Lock,
  EyeOff,
  Sparkles,
  Trash2,
  ArrowLeft,
  Home,
  AlertCircle
} from 'lucide-react';
import { toast } from 'sonner';
import AppShell from '../components/AppShell.jsx';
import { bookmarksApi } from '../api/endpoints.js';
import { useAuth } from '../hooks/useAuth.jsx';

const isSafeHttpUrl = (raw) => {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

// Android apps often send the URL inside `text` instead of `url`
const extractSharedUrl = (urlParam, textParam) => {
  const candidates = [urlParam, textParam].filter(Boolean);
  for (const raw of candidates) {
    const trimmed = String(raw).trim();
    if (isSafeHttpUrl(trimmed)) return trimmed;
    const match = trimmed.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
    if (match) {
      const cleaned = match[0].replace(/[.,;!?)]+$/, '');
      if (isSafeHttpUrl(cleaned)) return cleaned;
    }
  }
  return '';
};

const SharePage = () => {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isApproved = user?.is_approved === 1;

  const sharedTitle = (searchParams.get('title') || '').trim();
  const sharedText = (searchParams.get('text') || '').trim();
  const sharedUrlParam = (searchParams.get('url') || '').trim();
  const detectedUrl = extractSharedUrl(sharedUrlParam, sharedText);

  const [url, setUrl] = useState(detectedUrl);
  const [title, setTitle] = useState(
    sharedTitle || (sharedText && !isSafeHttpUrl(sharedText) ? sharedText.replace(/https?:\/\/\S+/gi, '').trim().slice(0, 120) : '')
  );
  const [icon, setIcon] = useState('');
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState([]);
  const [visibility, setVisibility] = useState('private'); // 'public' | 'private' | 'vault'
  const [existing, setExisting] = useState(null);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [savedResult, setSavedResult] = useState(null);

  useEffect(() => {
    let active = true;

    const loadInitial = async () => {
      try {
        const catData = await bookmarksApi.categories();
        if (active && Array.isArray(catData?.categories)) {
          setCategories(catData.categories);
        }
      } catch {
        // Ignore category load failure
      }

      if (!detectedUrl) return;

      try {
        const checkRes = await bookmarksApi.check(detectedUrl);
        if (active && checkRes?.exists && checkRes.bookmark) {
          const bm = checkRes.bookmark;
          setExisting(bm);
          setTitle((prev) => bm.title || prev);
          setIcon(bm.icon || '');
          setCategory(bm.category || '');
          setVisibility(bm.is_protected ? 'vault' : bm.is_public ? 'public' : 'private');
          return;
        }
      } catch {
        // Continue to preview fetch
      }

      // Auto-fetch metadata for new shared links
      setFetchingMeta(true);
      try {
        const meta = await bookmarksApi.preview(detectedUrl);
        if (!active) return;
        if (meta?.title) setTitle((prev) => prev || meta.title);
        if (meta?.icon && isSafeHttpUrl(meta.icon)) setIcon(meta.icon);
      } catch {
        // Keep shared title fallback
      } finally {
        if (active) setFetchingMeta(false);
      }
    };

    loadInitial();
    return () => {
      active = false;
    };
  }, [detectedUrl]);

  const handleRefreshMeta = async () => {
    const cleanUrl = url.trim();
    if (!isSafeHttpUrl(cleanUrl)) {
      toast.error('Enter a valid http:// or https:// URL');
      return;
    }
    setFetchingMeta(true);
    try {
      const meta = await bookmarksApi.preview(cleanUrl);
      if (meta?.title) setTitle(meta.title);
      if (meta?.icon && isSafeHttpUrl(meta.icon)) setIcon(meta.icon);
      if (meta?.url && isSafeHttpUrl(meta.url)) setUrl(meta.url);
      toast.success('Fetched title & icon');
    } catch (err) {
      toast.error(err.message || 'Could not fetch preview');
    } finally {
      setFetchingMeta(false);
    }
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
    queryClient.invalidateQueries({ queryKey: ['hub'] });
  };

  const saveMutation = useMutation({
    mutationFn: (payload) =>
      existing
        ? bookmarksApi.update(existing.id, payload)
        : bookmarksApi.create(payload),
    onSuccess: (res) => {
      setSavedResult(res.bookmark);
      setExisting(res.bookmark);
      invalidate();
      toast.success(existing ? 'Bookmark updated!' : 'Bookmark saved!');
    },
    onError: (err) => toast.error(err.message || 'Could not save bookmark')
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => bookmarksApi.remove(id),
    onSuccess: () => {
      setExisting(null);
      setSavedResult(null);
      invalidate();
      toast.success('Bookmark removed');
    },
    onError: (err) => toast.error(err.message)
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanUrl = url.trim();
    if (!isSafeHttpUrl(cleanUrl)) {
      toast.error('Please enter a valid http:// or https:// URL');
      return;
    }
    const isProtected = visibility === 'vault';
    const isPublic = visibility === 'public';
    saveMutation.mutate({
      url: cleanUrl,
      title: title.trim(),
      icon: icon && isSafeHttpUrl(icon) ? icon : '',
      category: category.trim(),
      isPublic,
      isProtected
    });
  };

  return (
    <AppShell>
      <div className="max-w-lg mx-auto px-4 pt-6 pb-10 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-secondary/15 text-secondary flex items-center justify-center shrink-0">
            <Bookmark className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight leading-tight">Save Shared Link</h1>
            <p className="text-xs text-base-content/60">Quickly add links shared from Android or any app.</p>
          </div>
        </div>

        {!isApproved && (
          <div role="alert" className="alert alert-warning rounded-2xl text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Your account needs admin approval before saving bookmarks.</span>
          </div>
        )}

        {savedResult ? (
          <div className="card bg-base-100 border border-success/40 shadow-sm rounded-2xl p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-success/15 text-success flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h2 className="font-bold text-lg">Saved to Apps Loader</h2>
              <p className="text-sm font-medium truncate">{savedResult.title || savedResult.url}</p>
              <p className="text-xs text-base-content/50 truncate">{savedResult.url}</p>
              <div className="flex items-center justify-center gap-1.5 pt-1">
                <span className={`badge badge-sm ${savedResult.is_protected ? 'badge-error' : savedResult.is_public ? 'badge-primary' : 'badge-ghost'}`}>
                  {savedResult.is_protected ? 'PIN Vault' : savedResult.is_public ? 'Public' : 'Private'}
                </span>
                {savedResult.category && (
                  <span className="badge badge-outline badge-sm">{savedResult.category}</span>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <a
                href={savedResult.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline btn-sm gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Open Link
              </a>
              <Link to="/dashboard" className="btn btn-primary btn-sm gap-1.5">
                <ArrowLeft className="w-3.5 h-3.5" /> Dashboard
              </Link>
              <Link to="/" className="btn btn-ghost btn-sm gap-1.5">
                <Home className="w-3.5 h-3.5" /> Hub
              </Link>
              <button type="button" onClick={() => window.close()} className="btn btn-ghost btn-sm">
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="card bg-base-100 border border-base-200 shadow-sm rounded-2xl p-5 space-y-4">
            {existing && (
              <div className="rounded-xl bg-success/10 border border-success/35 px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-success">
                <span>Already saved in your bookmarks</span>
                <button
                  type="button"
                  onClick={() => deleteMutation.mutate(existing.id)}
                  disabled={deleteMutation.isPending}
                  className="btn btn-ghost btn-xs text-error gap-1"
                >
                  <Trash2 className="w-3 h-3" /> Delete
                </button>
              </div>
            )}

            {!detectedUrl && (
              <div className="rounded-xl bg-warning/10 border border-warning/35 px-3.5 py-2.5 text-xs text-warning">
                No valid HTTP(S) URL was detected in the shared data. You can paste one below.
              </div>
            )}

            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                URL
              </span>
              <div className="flex items-center gap-2">
                <img
                  src={icon && isSafeHttpUrl(icon) ? icon : '/icons/icon-192.png'}
                  alt=""
                  className="w-9 h-9 rounded-xl border border-base-300 bg-base-200 object-contain p-1 shrink-0"
                  onError={(e) => {
                    e.currentTarget.src = '/icons/icon-192.png';
                  }}
                />
                <input
                  type="url"
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="input input-bordered input-sm w-full"
                />
                <button
                  type="button"
                  onClick={handleRefreshMeta}
                  disabled={fetchingMeta || !url.trim()}
                  className="btn btn-neutral btn-sm btn-square shrink-0"
                  title="Auto-fill title and icon"
                >
                  {fetchingMeta ? (
                    <span className="loading loading-spinner loading-xs" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                </button>
              </div>
            </label>

            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                Title
              </span>
              <input
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Page title"
                className="input input-bordered input-sm w-full"
              />
            </label>

            <div className="space-y-2">
              <label className="form-control w-full">
                <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                  Category (optional)
                </span>
                <input
                  type="text"
                  maxLength={40}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="e.g. Dev, Tools, Reading"
                  className="input input-bordered input-sm w-full"
                />
              </label>

              {categories.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {categories.slice(0, 12).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`btn btn-xs rounded-full ${category === cat ? 'btn-primary' : 'btn-ghost bg-base-200'}`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setVisibility('public')}
                className={`btn btn-sm gap-1 ${visibility === 'public' ? 'btn-primary' : 'btn-outline border-base-300'}`}
              >
                <Eye className="w-3.5 h-3.5" /> Public
              </button>
              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`btn btn-sm gap-1 ${visibility === 'private' ? 'btn-neutral' : 'btn-outline border-base-300'}`}
              >
                <EyeOff className="w-3.5 h-3.5" /> Private
              </button>
              <button
                type="button"
                onClick={() => setVisibility('vault')}
                className={`btn btn-sm gap-1 ${visibility === 'vault' ? 'btn-error text-white' : 'btn-outline border-base-300 text-error'}`}
              >
                <Lock className="w-3.5 h-3.5" /> Vault
              </button>
            </div>

            <button
              type="submit"
              disabled={!isApproved || saveMutation.isPending}
              className="btn btn-secondary w-full gap-2"
            >
              {saveMutation.isPending ? (
                <span className="loading loading-spinner loading-xs" />
              ) : (
                <Bookmark className="w-4 h-4" />
              )}
              {existing ? 'Update Bookmark' : 'Save Bookmark'}
            </button>
          </form>
        )}
      </div>
    </AppShell>
  );
};

export default SharePage;
