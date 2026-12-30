import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  ExternalLink,
  Copy,
  Check,
  Sparkles,
  Globe,
  Bookmark,
  Lock,
  Plus,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import AppShell from '../components/AppShell.jsx';
import PinModal from '../components/PinModal.jsx';
import { CardGridSkeleton } from '../components/Skeletons.jsx';
import { hubApi } from '../api/endpoints.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { useDebounce } from '../hooks/useDebounce.js';

const getHostname = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

const HubPage = () => {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [copiedId, setCopiedId] = useState('');
  const [pinOpen, setPinOpen] = useState(false);
  const debouncedSearch = useDebounce(search, 160);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['hub'],
    queryFn: hubApi.get
  });

  const featuredApps = data?.featuredApps || [];
  const publicBookmarks = data?.publicBookmarks || [];

  const categories = useMemo(() => {
    const set = new Set();
    publicBookmarks.forEach((bm) => {
      if (bm.category && bm.category.trim()) set.add(bm.category.trim());
    });
    return Array.from(set).sort();
  }, [publicBookmarks]);

  const query = debouncedSearch.trim().toLowerCase();

  const filteredApps = useMemo(() => {
    if (activeFilter !== 'all' && activeFilter !== 'apps') return [];
    if (!query) return featuredApps;
    return featuredApps.filter(
      (a) =>
        (a.title || '').toLowerCase().includes(query) ||
        (a.slug || '').toLowerCase().includes(query) ||
        (a.author || '').toLowerCase().includes(query)
    );
  }, [featuredApps, activeFilter, query]);

  const filteredBookmarks = useMemo(() => {
    if (activeFilter === 'apps') return [];
    return publicBookmarks.filter((bm) => {
      const catMatch =
        activeFilter === 'all' ||
        activeFilter === 'bookmarks' ||
        (bm.category || '').trim() === activeFilter;
      if (!catMatch) return false;
      if (!query) return true;
      return (
        (bm.title || '').toLowerCase().includes(query) ||
        (bm.url || '').toLowerCase().includes(query) ||
        (bm.category || '').toLowerCase().includes(query)
      );
    });
  }, [publicBookmarks, activeFilter, query]);

  const copyLink = async (id, url) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      toast.success('Link copied');
      setTimeout(() => setCopiedId(''), 1400);
    } catch {
      toast.error('Could not copy link');
    }
  };

  const pillClass = (key) =>
    `btn btn-xs sm:btn-sm rounded-full shrink-0 transition-all ${
      activeFilter === key ? 'btn-primary shadow-sm' : 'btn-ghost bg-base-100 border border-base-300/70'
    }`;

  return (
    <AppShell apps={featuredApps} bookmarks={publicBookmarks}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        {/* Hero / Search Header */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary/12 via-base-100 to-secondary/10 border border-base-300/70 p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <div className="inline-flex items-center gap-1.5 badge badge-primary badge-outline badge-sm font-semibold">
                <Sparkles className="w-3 h-3" /> Live Resource Hub
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-base-content">
                Launch apps &amp; bookmarks in one tap
              </h1>
              <p className="text-sm text-base-content/65">
                Instant access to featured hosted web apps, curated resources, and your PIN-protected vault.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPinOpen(true)}
                className="btn btn-outline btn-error btn-sm gap-2"
              >
                <Lock className="w-4 h-4" /> Unlock Vault
              </button>
              {user && (
                <Link to="/dashboard" className="btn btn-primary btn-sm gap-1.5 shadow-sm">
                  <Plus className="w-4 h-4" /> Deploy / Add
                </Link>
              )}
            </div>
          </div>

          {/* Search Input */}
          <div className="mt-6 relative max-w-2xl">
            <Search className="w-4 h-4 text-base-content/45 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search hosted apps, bookmarks, or categories..."
              className="input input-bordered w-full pl-11 pr-10 h-12 rounded-2xl bg-base-100 shadow-xs text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="btn btn-ghost btn-circle btn-xs absolute right-3 top-1/2 -translate-y-1/2"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </section>

        {/* Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button type="button" onClick={() => setActiveFilter('all')} className={pillClass('all')}>
            All ({featuredApps.length + publicBookmarks.length})
          </button>
          <button type="button" onClick={() => setActiveFilter('apps')} className={pillClass('apps')}>
            <Globe className="w-3.5 h-3.5" /> Apps ({featuredApps.length})
          </button>
          <button type="button" onClick={() => setActiveFilter('bookmarks')} className={pillClass('bookmarks')}>
            <Bookmark className="w-3.5 h-3.5" /> Bookmarks ({publicBookmarks.length})
          </button>
          {categories.map((cat) => (
            <button key={cat} type="button" onClick={() => setActiveFilter(cat)} className={pillClass(cat)}>
              {cat}
            </button>
          ))}
        </div>

        {isLoading ? (
          <CardGridSkeleton count={6} />
        ) : isError ? (
          <div className="card bg-base-100 border border-error/30 p-8 text-center rounded-2xl space-y-3">
            <p className="text-sm text-error font-medium">Could not load hub content.</p>
            <button type="button" onClick={() => refetch()} className="btn btn-sm btn-primary mx-auto">
              Retry
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Featured Hosted Apps */}
            {filteredApps.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-base-content/60 flex items-center gap-2">
                    <Globe className="w-4 h-4 text-primary" /> Featured Apps
                  </h2>
                  <span className="badge badge-ghost badge-sm font-mono">{filteredApps.length}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredApps.map((app) => {
                    const liveUrl = `${window.location.origin}/sites/${app.slug}/`;
                    return (
                      <div
                        key={app.slug}
                        className="group rounded-2xl bg-base-100 border border-base-200 hover:border-primary/40 hover:shadow-md transition-all p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-extrabold shrink-0">
                              {(app.title || app.slug).charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <h3 className="font-bold text-base truncate group-hover:text-primary transition-colors">
                                {app.title || app.slug}
                              </h3>
                              <p className="text-xs font-mono text-base-content/50 truncate">
                                /sites/{app.slug}/
                              </p>
                            </div>
                          </div>
                          <span className="badge badge-warning badge-xs font-bold uppercase shrink-0">
                            Featured
                          </span>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-base-200/70">
                          <span className="text-[11px] text-base-content/50">
                            by <span className="font-medium text-base-content/75">{app.author}</span>
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => copyLink(`app-${app.slug}`, liveUrl)}
                              className="btn btn-ghost btn-circle btn-xs"
                              title="Copy app URL"
                            >
                              {copiedId === `app-${app.slug}` ? (
                                <Check className="w-3.5 h-3.5 text-success" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <a
                              href={`/sites/${app.slug}/`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-primary btn-xs gap-1"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Public Bookmarks */}
            {filteredBookmarks.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-base-content/60 flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-secondary" /> Bookmarks &amp; Links
                  </h2>
                  <span className="badge badge-ghost badge-sm font-mono">{filteredBookmarks.length}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {filteredBookmarks.map((bm) => (
                    <div
                      key={bm.id}
                      className="group rounded-2xl bg-base-100 border border-base-200 hover:border-secondary/40 hover:shadow-md transition-all p-3.5 flex items-center gap-3"
                    >
                      <a
                        href={bm.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-3 min-w-0 flex-1"
                      >
                        <div className="w-10 h-10 rounded-xl bg-base-200/80 border border-base-300/60 flex items-center justify-center p-1.5 shrink-0">
                          <img
                            src={bm.icon || '/icons/icon-192.png'}
                            alt=""
                            className="w-6 h-6 object-contain rounded"
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.src = '/icons/icon-192.png';
                            }}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-sm truncate group-hover:text-secondary transition-colors">
                            {bm.title || getHostname(bm.url)}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-base-content/50">
                            <span className="truncate">{getHostname(bm.url)}</span>
                            {bm.category && (
                              <span className="badge badge-ghost badge-xs shrink-0">{bm.category}</span>
                            )}
                          </div>
                        </div>
                      </a>
                      <button
                        type="button"
                        onClick={() => copyLink(`bm-${bm.id}`, bm.url)}
                        className="btn btn-ghost btn-circle btn-xs opacity-60 hover:opacity-100 shrink-0"
                        title="Copy URL"
                      >
                        {copiedId === `bm-${bm.id}` ? (
                          <Check className="w-3.5 h-3.5 text-success" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Empty State */}
            {filteredApps.length === 0 && filteredBookmarks.length === 0 && (
              <div className="card bg-base-100 border-2 border-dashed border-base-300 rounded-2xl p-12 text-center space-y-2">
                <Search className="w-8 h-8 mx-auto text-base-content/35" />
                <h3 className="font-bold text-base">Nothing matched</h3>
                <p className="text-sm text-base-content/55">
                  {query ? `No apps or bookmarks match "${query}".` : 'No featured apps or public bookmarks yet.'}
                </p>
                {query && (
                  <button type="button" onClick={() => setSearch('')} className="btn btn-sm btn-ghost mx-auto mt-2">
                    Clear search
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <PinModal open={pinOpen} onClose={() => setPinOpen(false)} />
    </AppShell>
  );
};

export default HubPage;
