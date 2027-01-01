import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  UploadCloud,
  Code2,
  ExternalLink,
  Copy,
  Check,
  Pencil,
  Trash2,
  Download,
  Bookmark,
  Globe,
  Lock,
  Eye,
  KeyRound,
  Search,
  Sparkles,
  Plus,
  X,
  AlertCircle,
  FileCode
} from 'lucide-react';
import { toast } from 'sonner';
import AppShell from '../components/AppShell.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ExtensionTokensCard from '../components/ExtensionTokensCard.jsx';
import { CardGridSkeleton } from '../components/Skeletons.jsx';
import { appsApi, bookmarksApi } from '../api/endpoints.js';
import { useAuth } from '../hooks/useAuth.jsx';

const toSlug = (str) =>
  String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);

const DashboardPage = () => {
  const { user, refetchUser } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);

  const [section, setSection] = useState('apps');
  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  // Deploy form
  const [deployTitle, setDeployTitle] = useState('');
  const [deploySlug, setDeploySlug] = useState('');
  const [deployFile, setDeployFile] = useState(null);
  const [dragging, setDragging] = useState(false);

  // Edit app modal
  const [editingApp, setEditingApp] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editFile, setEditFile] = useState(null);

  // Delete dialogs
  const [deleteAppTarget, setDeleteAppTarget] = useState(null);
  const [deleteBmTarget, setDeleteBmTarget] = useState(null);

  // Bookmark filter, bulk select & edit modal
  const [bmFilter, setBmFilter] = useState('all'); // 'all' | 'public' | 'private' | 'vault'
  const [selectedBmIds, setSelectedBmIds] = useState(() => new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [editingBm, setEditingBm] = useState(null);
  const [editBmForm, setEditBmForm] = useState({ url: '', title: '', icon: '', category: '', visibility: 'private' });
  const importInputRef = useRef(null);

  // Bookmark form (Private by default)
  const [bmUrl, setBmUrl] = useState('');
  const [bmTitle, setBmTitle] = useState('');
  const [bmIcon, setBmIcon] = useState('');
  const [bmCategory, setBmCategory] = useState('');
  const [bmPublic, setBmPublic] = useState(false);
  const [bmProtected, setBmProtected] = useState(false);
  const [bmExpanded, setBmExpanded] = useState(false);
  const [fetchingMeta, setFetchingMeta] = useState(false);

  // PIN form
  const [pinInput, setPinInput] = useState('');

  const { data: appsData, isLoading: appsLoading } = useQuery({
    queryKey: ['apps'],
    queryFn: appsApi.list
  });
  const { data: bmData, isLoading: bmLoading } = useQuery({
    queryKey: ['bookmarks'],
    queryFn: bookmarksApi.list
  });

  const apps = appsData?.apps || [];
  const bookmarks = bmData?.bookmarks || [];
  const isApproved = user?.is_approved === 1;

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) => (a.title || '').toLowerCase().includes(q) || a.slug.toLowerCase().includes(q)
    );
  }, [apps, search]);

  const filteredBookmarks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookmarks.filter((b) => {
      if (bmFilter === 'public' && !(b.is_public === 1 && b.is_protected === 0)) return false;
      if (bmFilter === 'private' && !(b.is_public === 0 && b.is_protected === 0)) return false;
      if (bmFilter === 'vault' && b.is_protected !== 1) return false;
      if (!q) return true;
      return (
        (b.title || '').toLowerCase().includes(q) ||
        b.url.toLowerCase().includes(q) ||
        (b.category || '').toLowerCase().includes(q)
      );
    });
  }, [bookmarks, search, bmFilter]);

  const invalidateApps = () => {
    queryClient.invalidateQueries({ queryKey: ['apps'] });
    queryClient.invalidateQueries({ queryKey: ['hub'] });
  };
  const invalidateBookmarks = () => {
    queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
    queryClient.invalidateQueries({ queryKey: ['hub'] });
  };

  // Mutations
  const deployMutation = useMutation({
    mutationFn: (formData) => appsApi.create(formData),
    onSuccess: (res) => {
      toast.success(`Deployed at /sites/${res.app.slug}/`);
      setDeployTitle('');
      setDeploySlug('');
      setDeployFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      invalidateApps();
    },
    onError: (err) => toast.error(err.message)
  });

  const updateAppMutation = useMutation({
    mutationFn: ({ slug, formData }) => appsApi.update(slug, formData),
    onSuccess: () => {
      toast.success('Application updated');
      setEditingApp(null);
      setEditFile(null);
      invalidateApps();
    },
    onError: (err) => toast.error(err.message)
  });

  const deleteAppMutation = useMutation({
    mutationFn: (slug) => appsApi.remove(slug),
    onSuccess: () => {
      toast.success('Application deleted');
      setDeleteAppTarget(null);
      invalidateApps();
    },
    onError: (err) => toast.error(err.message)
  });

  const createBmMutation = useMutation({
    mutationFn: (payload) => bookmarksApi.create(payload),
    onSuccess: () => {
      toast.success('Bookmark saved');
      setBmUrl('');
      setBmTitle('');
      setBmIcon('');
      setBmCategory('');
      setBmPublic(false);
      setBmProtected(false);
      setBmExpanded(false);
      invalidateBookmarks();
    },
    onError: (err) => toast.error(err.message)
  });

  const deleteBmMutation = useMutation({
    mutationFn: (id) => bookmarksApi.remove(id),
    onSuccess: (_res, id) => {
      toast.success('Bookmark removed');
      setDeleteBmTarget(null);
      setSelectedBmIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      invalidateBookmarks();
    },
    onError: (err) => toast.error(err.message)
  });

  const bulkUpdateBmMutation = useMutation({
    mutationFn: ({ ids, visibility }) => bookmarksApi.bulkUpdate(ids, visibility),
    onSuccess: (res, vars) => {
      toast.success(`Updated ${res.updated} bookmark(s) to ${vars.visibility}`);
      setSelectedBmIds(new Set());
      invalidateBookmarks();
    },
    onError: (err) => toast.error(err.message)
  });

  const bulkDeleteBmMutation = useMutation({
    mutationFn: (ids) => bookmarksApi.bulkDelete(ids),
    onSuccess: (res) => {
      toast.success(`Deleted ${res.deleted} bookmark(s)`);
      setSelectedBmIds(new Set());
      setBulkDeleteOpen(false);
      invalidateBookmarks();
    },
    onError: (err) => toast.error(err.message)
  });

  const toggleSelectBm = (id) => {
    setSelectedBmIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allFilteredSelected =
    filteredBookmarks.length > 0 && filteredBookmarks.every((bm) => selectedBmIds.has(bm.id));

  const toggleSelectAllFiltered = () => {
    setSelectedBmIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredBookmarks.forEach((bm) => next.delete(bm.id));
      } else {
        filteredBookmarks.forEach((bm) => next.add(bm.id));
      }
      return next;
    });
  };

  const selectedIdsArray = Array.from(selectedBmIds);

  const updateBmMutation = useMutation({
    mutationFn: ({ id, payload }) => bookmarksApi.update(id, payload),
    onSuccess: () => {
      toast.success('Bookmark updated');
      setEditingBm(null);
      invalidateBookmarks();
    },
    onError: (err) => toast.error(err.message)
  });

  const importBmMutation = useMutation({
    mutationFn: (payload) => bookmarksApi.importData(payload),
    onSuccess: (res) => {
      toast.success(`Imported ${res.imported} bookmark(s) (${res.skipped} duplicate(s) skipped)`);
      if (importInputRef.current) importInputRef.current.value = '';
      invalidateBookmarks();
    },
    onError: (err) => toast.error(err.message)
  });

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (/\.json$/i.test(file.name)) {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : parsed?.bookmarks;
        if (!Array.isArray(list)) throw new Error('JSON file must contain a bookmarks array.');
        importBmMutation.mutate({ bookmarks: list });
      } else {
        importBmMutation.mutate({ html: text });
      }
    } catch (err) {
      toast.error(err.message || 'Could not read import file');
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const openEditBookmark = (bm) => {
    setEditingBm(bm);
    setEditBmForm({
      url: bm.url || '',
      title: bm.title || '',
      icon: bm.icon || '',
      category: bm.category || '',
      visibility: bm.is_protected ? 'vault' : bm.is_public ? 'public' : 'private'
    });
  };

  const savePinMutation = useMutation({
    mutationFn: (pin) => bookmarksApi.setPin(pin),
    onSuccess: () => {
      toast.success('Vault PIN saved');
      setPinInput('');
      refetchUser();
    },
    onError: (err) => toast.error(err.message)
  });

  const removePinMutation = useMutation({
    mutationFn: () => bookmarksApi.removePin(),
    onSuccess: () => {
      toast.success('Vault PIN removed');
      refetchUser();
    },
    onError: (err) => toast.error(err.message)
  });

  // Handlers
  const handleFilePick = (file) => {
    if (!file) return;
    if (!/\.html?$/i.test(file.name)) {
      toast.error('Please upload an .html or .htm file');
      return;
    }
    setDeployFile(file);
    if (!deployTitle) {
      const base = file.name.replace(/\.html?$/i, '').replace(/[-_]+/g, ' ');
      setDeployTitle(base);
    }
    if (!deploySlug) {
      setDeploySlug(toSlug(file.name.replace(/\.html?$/i, '')));
    }
  };

  const handleDeploySubmit = (e) => {
    e.preventDefault();
    if (!deployFile) {
      toast.error('Choose an HTML file first');
      return;
    }
    const fd = new FormData();
    fd.append('htmlFile', deployFile);
    fd.append('title', deployTitle.trim());
    fd.append('slug', toSlug(deploySlug));
    deployMutation.mutate(fd);
  };

  const handleFetchMetadata = async () => {
    const raw = bmUrl.trim();
    if (!raw || raw.length < 4) return;
    setFetchingMeta(true);
    try {
      const meta = await bookmarksApi.preview(raw);
      if (meta.url) setBmUrl(meta.url);
      if (meta.title) setBmTitle(meta.title);
      if (meta.icon) setBmIcon(meta.icon);
      setBmExpanded(true);
      toast.success('Auto-filled title & icon');
    } catch (err) {
      toast.error(err.message || 'Could not auto-fill metadata');
      setBmExpanded(true);
    } finally {
      setFetchingMeta(false);
    }
  };

  const copyText = async (key, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopiedKey(''), 1400);
    } catch {
      toast.error('Copy failed');
    }
  };

  const vaultCount = bookmarks.filter((b) => b.is_protected).length;
  const featuredCount = apps.filter((a) => a.is_featured).length;

  return (
    <AppShell apps={apps} bookmarks={bookmarks}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Dashboard</h1>
            <p className="text-sm text-base-content/60 mt-1">
              Deploy single-page web apps, edit in Code Studio, and manage your bookmarks.
            </p>
          </div>
          <Link to="/fiddle" className="btn btn-primary btn-sm gap-2 shadow-sm self-start sm:self-auto">
            <Code2 className="w-4 h-4" /> New Fiddle
          </Link>
        </div>

        {/* Pending Approval Banner */}
        {!isApproved && (
          <div role="alert" className="alert alert-warning rounded-2xl shadow-xs text-sm">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <div>
              <h3 className="font-bold">Account pending approval</h3>
              <p className="text-xs opacity-85">
                An administrator needs to approve your account before you can deploy apps or add bookmarks.
              </p>
            </div>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl bg-base-100 border border-base-200 p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-base-content/55">Deployments</div>
            <div className="text-2xl font-extrabold mt-1">{apps.length}</div>
          </div>
          <div className="rounded-2xl bg-base-100 border border-base-200 p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-base-content/55">Featured</div>
            <div className="text-2xl font-extrabold mt-1 text-primary">{featuredCount}</div>
          </div>
          <div className="rounded-2xl bg-base-100 border border-base-200 p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-base-content/55">Bookmarks</div>
            <div className="text-2xl font-extrabold mt-1 text-secondary">{bookmarks.length}</div>
          </div>
          <div className="rounded-2xl bg-base-100 border border-base-200 p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-base-content/55">Vault Items</div>
            <div className="text-2xl font-extrabold mt-1 text-error">{vaultCount}</div>
          </div>
        </div>

        {/* Section Tabs + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div role="tablist" className="tabs tabs-box bg-base-100 border border-base-200 p-1 w-fit">
            <button
              type="button"
              role="tab"
              onClick={() => setSection('apps')}
              className={`tab tab-sm gap-1.5 font-semibold ${section === 'apps' ? 'tab-active' : ''}`}
            >
              <Globe className="w-3.5 h-3.5" /> Apps ({apps.length})
            </button>
            <button
              type="button"
              role="tab"
              onClick={() => setSection('bookmarks')}
              className={`tab tab-sm gap-1.5 font-semibold ${section === 'bookmarks' ? 'tab-active' : ''}`}
            >
              <Bookmark className="w-3.5 h-3.5" /> Bookmarks ({bookmarks.length})
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-base-content/45 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${section}...`}
              className="input input-bordered input-sm w-full pl-8"
            />
          </div>
        </div>

        {/* APPS SECTION */}
        {section === 'apps' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Drag & Drop Deploy Card */}
            <div className="lg:col-span-1">
              <form
                onSubmit={handleDeploySubmit}
                className="rounded-2xl bg-base-100 border border-base-200 shadow-xs p-5 space-y-4 lg:sticky lg:top-20"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                    <UploadCloud className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-bold text-base leading-tight">Deploy HTML App</h2>
                    <p className="text-[11px] text-base-content/55">Single-file .html up to 5MB</p>
                  </div>
                </div>

                {/* Dropzone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    handleFilePick(e.dataTransfer.files?.[0]);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer transition-all ${
                    dragging
                      ? 'border-primary bg-primary/8 scale-[1.01]'
                      : deployFile
                        ? 'border-success/60 bg-success/5'
                        : 'border-base-300 hover:border-primary/50 hover:bg-base-200/40'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".html,.htm"
                    className="hidden"
                    onChange={(e) => handleFilePick(e.target.files?.[0])}
                  />
                  {deployFile ? (
                    <div className="space-y-1">
                      <FileCode className="w-7 h-7 mx-auto text-success" />
                      <div className="text-xs font-bold truncate">{deployFile.name}</div>
                      <div className="text-[11px] text-base-content/55">
                        {(deployFile.size / 1024).toFixed(1)} KB • Tap to replace
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <UploadCloud className="w-7 h-7 mx-auto text-base-content/40" />
                      <div className="text-xs font-semibold">Drop .html file or click to browse</div>
                      <div className="text-[11px] text-base-content/50">Instant static hosting</div>
                    </div>
                  )}
                </div>

                <label className="form-control w-full">
                  <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                    App Title
                  </span>
                  <input
                    type="text"
                    value={deployTitle}
                    onChange={(e) => setDeployTitle(e.target.value)}
                    placeholder="My Awesome Tool"
                    className="input input-bordered input-sm w-full"
                    disabled={!isApproved}
                  />
                </label>

                <label className="form-control w-full">
                  <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                    URL Slug
                  </span>
                  <input
                    type="text"
                    value={deploySlug}
                    onChange={(e) => setDeploySlug(e.target.value)}
                    placeholder="my-awesome-tool"
                    className="input input-bordered input-sm w-full font-mono text-xs"
                    disabled={!isApproved}
                  />
                  <span className="text-[11px] font-mono text-primary/80 mt-1">
                    {toSlug(deploySlug) ? `/sites/${toSlug(deploySlug)}/` : 'Preview: /sites/.../'}
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={!isApproved || !deployFile || deployMutation.isPending}
                  className="btn btn-primary btn-sm w-full gap-2"
                >
                  {deployMutation.isPending ? (
                    <span className="loading loading-spinner loading-xs" />
                  ) : (
                    <UploadCloud className="w-4 h-4" />
                  )}
                  Deploy Application
                </button>
              </form>
            </div>

            {/* Apps Grid */}
            <div className="lg:col-span-2">
              {appsLoading ? (
                <CardGridSkeleton count={4} />
              ) : filteredApps.length === 0 ? (
                <div className="card bg-base-100 border-2 border-dashed border-base-300 rounded-2xl p-10 text-center space-y-3">
                  <Globe className="w-10 h-10 mx-auto text-base-content/30" />
                  <h3 className="font-bold">No deployments yet</h3>
                  <p className="text-xs text-base-content/60 max-w-xs mx-auto">
                    Upload an HTML file on the left or create a live project in Code Studio.
                  </p>
                  <Link to="/fiddle" className="btn btn-primary btn-sm mx-auto gap-1.5">
                    <Code2 className="w-4 h-4" /> Launch Studio
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {filteredApps.map((app) => {
                    const liveUrl = `${window.location.origin}/sites/${app.slug}/`;
                    const updated = app.updated_at || app.created_at;
                    return (
                      <div
                        key={app.slug}
                        className="rounded-2xl bg-base-100 border border-base-200 hover:border-primary/40 hover:shadow-md transition-all p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="font-bold text-base truncate" title={app.title || app.slug}>
                                {app.title || app.slug}
                              </h3>
                              <div className="flex items-center gap-1 mt-0.5">
                                <span className="badge badge-ghost badge-xs font-mono truncate max-w-[180px]">
                                  /sites/{app.slug}/
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyText(`url-${app.slug}`, liveUrl)}
                                  className="btn btn-ghost btn-circle btn-xs"
                                  title="Copy live URL"
                                >
                                  {copiedKey === `url-${app.slug}` ? (
                                    <Check className="w-3 h-3 text-success" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            </div>
                            {app.is_featured ? (
                              <span className="badge badge-warning badge-xs font-bold uppercase shrink-0">
                                Featured
                              </span>
                            ) : null}
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-base-content/50 pt-1">
                            <span className="truncate max-w-[140px]">{app.original_name}</span>
                            <span>{new Date(updated).toLocaleDateString()}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-base-200/70">
                          <a
                            href={`/sites/${app.slug}/`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-primary btn-xs gap-1"
                          >
                            Open <ExternalLink className="w-3 h-3" />
                          </a>
                          <Link to={`/fiddle/${app.slug}`} className="btn btn-outline btn-xs gap-1">
                            <Code2 className="w-3 h-3" /> Studio
                          </Link>
                          <a
                            href={`/api/apps/${encodeURIComponent(app.slug)}/download`}
                            className="btn btn-ghost btn-xs btn-circle"
                            title="Download HTML"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                          {isApproved && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingApp(app);
                                  setEditTitle(app.title || app.slug);
                                  setEditFile(null);
                                }}
                                className="btn btn-ghost btn-xs btn-circle"
                                title="Edit metadata or replace file"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteAppTarget(app)}
                                className="btn btn-ghost btn-xs btn-circle text-error hover:bg-error/10 ml-auto"
                                title="Delete app"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* BOOKMARKS & VAULT SECTION */}
        {section === 'bookmarks' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 space-y-4">
              {/* Add Bookmark Card */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createBmMutation.mutate({
                    url: bmUrl.trim(),
                    title: bmTitle.trim(),
                    icon: bmIcon.trim(),
                    category: bmCategory.trim(),
                    isPublic: bmProtected ? false : bmPublic,
                    isProtected: bmProtected
                  });
                }}
                className="rounded-2xl bg-base-100 border border-base-200 shadow-xs p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-secondary/10 text-secondary flex items-center justify-center">
                      <Bookmark className="w-5 h-5" />
                    </div>
                    <h2 className="font-bold text-base">Add Bookmark</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBmExpanded((v) => !v)}
                    className="link link-primary text-xs font-semibold"
                  >
                    {bmExpanded ? 'Less' : 'Manual'}
                  </button>
                </div>

                <label className="form-control w-full">
                  <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                    Website URL
                  </span>
                  <div className="join w-full">
                    <input
                      type="text"
                      required
                      value={bmUrl}
                      onChange={(e) => setBmUrl(e.target.value)}
                      placeholder="https://github.com"
                      className="join-item input input-bordered input-sm w-full"
                      disabled={!isApproved}
                    />
                    <button
                      type="button"
                      onClick={handleFetchMetadata}
                      disabled={!isApproved || fetchingMeta || !bmUrl.trim()}
                      className="join-item btn btn-neutral btn-sm gap-1"
                    >
                      {fetchingMeta ? (
                        <span className="loading loading-spinner loading-xs" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      Fill
                    </button>
                  </div>
                </label>

                <label className="form-control w-full">
                  <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                    Category (optional)
                  </span>
                  <input
                    type="text"
                    value={bmCategory}
                    onChange={(e) => setBmCategory(e.target.value)}
                    placeholder="e.g. Dev, Tools, AI"
                    className="input input-bordered input-sm w-full"
                    disabled={!isApproved}
                  />
                </label>

                <div className="rounded-xl bg-base-200/50 border border-base-200 p-3 space-y-2">
                  <label className="flex items-center justify-between cursor-pointer text-xs font-medium">
                    <span className="flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-primary" /> Public on Hub
                    </span>
                    <input
                      type="checkbox"
                      checked={bmProtected ? false : bmPublic}
                      disabled={bmProtected || !isApproved}
                      onChange={(e) => setBmPublic(e.target.checked)}
                      className="checkbox checkbox-primary checkbox-sm"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer text-xs font-medium text-error pt-2 border-t border-base-300/60">
                    <span className="flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" /> PIN-Protected Vault
                    </span>
                    <input
                      type="checkbox"
                      checked={bmProtected}
                      disabled={!isApproved}
                      onChange={(e) => setBmProtected(e.target.checked)}
                      className="checkbox checkbox-error checkbox-sm"
                    />
                  </label>
                </div>

                {bmExpanded && (
                  <div className="space-y-3 pt-2 border-t border-base-200">
                    <input
                      type="text"
                      value={bmTitle}
                      onChange={(e) => setBmTitle(e.target.value)}
                      placeholder="Custom title"
                      className="input input-bordered input-sm w-full"
                    />
                    <div className="flex items-center gap-2">
                      <img
                        src={bmIcon || '/icons/icon-192.png'}
                        alt=""
                        className="w-8 h-8 rounded-lg border border-base-300 object-contain bg-base-200 p-0.5 shrink-0"
                        onError={(e) => {
                          e.currentTarget.src = '/icons/icon-192.png';
                        }}
                      />
                      <input
                        type="text"
                        value={bmIcon}
                        onChange={(e) => setBmIcon(e.target.value)}
                        placeholder="Icon URL (optional)"
                        className="input input-bordered input-sm flex-1 text-xs"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!isApproved || createBmMutation.isPending}
                  className="btn btn-secondary btn-sm w-full gap-1.5"
                >
                  {createBmMutation.isPending ? (
                    <span className="loading loading-spinner loading-xs" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  Save Bookmark
                </button>
              </form>

              {/* Vault PIN Card */}
              <div className="rounded-2xl bg-base-100 border border-base-200 shadow-xs p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold text-error">
                    <KeyRound className="w-4 h-4" /> Vault Security PIN
                  </div>
                  <span className={`badge badge-xs ${user?.hasPin ? 'badge-success' : 'badge-ghost'}`}>
                    {user?.hasPin ? 'Active' : 'Not set'}
                  </span>
                </div>
                <p className="text-[11px] text-base-content/60">
                  Set a 4–8 digit numeric PIN to unlock your private bookmarks from the Hub.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    savePinMutation.mutate(pinInput);
                  }}
                  className="join w-full"
                >
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    minLength={4}
                    required
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="4–8 digits"
                    className="join-item input input-bordered input-sm w-full font-mono text-center tracking-widest"
                  />
                  <button
                    type="submit"
                    disabled={savePinMutation.isPending || pinInput.length < 4}
                    className="join-item btn btn-error btn-sm text-white"
                  >
                    Save
                  </button>
                </form>
                {user?.hasPin && (
                  <button
                    type="button"
                    onClick={() => removePinMutation.mutate()}
                    disabled={removePinMutation.isPending}
                    className="btn btn-ghost btn-xs text-base-content/60 hover:text-error"
                  >
                    Remove PIN
                  </button>
                )}
              </div>

              {/* Browser Extension API Tokens */}
              <ExtensionTokensCard />
            </div>

            {/* Bookmarks List */}
            <div className="lg:col-span-2 space-y-4">
              {/* Filter + Import/Export Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-base-100 border border-base-200 rounded-2xl p-3">
                <div className="flex items-center gap-1 flex-wrap">
                  {[
                    { key: 'all', label: 'All' },
                    { key: 'public', label: 'Public' },
                    { key: 'private', label: 'Private' },
                    { key: 'vault', label: 'Vault' }
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setBmFilter(f.key)}
                      className={`btn btn-xs rounded-full ${bmFilter === f.key ? 'btn-primary' : 'btn-ghost'}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".json,.html,.htm"
                    className="hidden"
                    onChange={handleImportFile}
                  />
                  {isApproved && (
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      disabled={importBmMutation.isPending}
                      className="btn btn-outline btn-xs gap-1"
                      title="Import Chrome/Firefox HTML or JSON bookmarks"
                    >
                      {importBmMutation.isPending ? (
                        <span className="loading loading-spinner loading-xs" />
                      ) : (
                        <UploadCloud className="w-3.5 h-3.5" />
                      )}
                      Import
                    </button>
                  )}
                  <a
                    href={bookmarksApi.exportUrl('json')}
                    className="btn btn-ghost btn-xs gap-1"
                    title="Export bookmarks as JSON"
                  >
                    <Download className="w-3.5 h-3.5" /> JSON
                  </a>
                  <a
                    href={bookmarksApi.exportUrl('html')}
                    className="btn btn-ghost btn-xs gap-1"
                    title="Export bookmarks as Chrome/Firefox HTML"
                  >
                    <Download className="w-3.5 h-3.5" /> HTML
                  </a>
                </div>
              </div>

              {bmLoading ? (
                <CardGridSkeleton count={4} />
              ) : filteredBookmarks.length === 0 ? (
                <div className="card bg-base-100 border-2 border-dashed border-base-300 rounded-2xl p-10 text-center space-y-2">
                  <Bookmark className="w-10 h-10 mx-auto text-base-content/30" />
                  <h3 className="font-bold">No bookmarks found</h3>
                  <p className="text-xs text-base-content/60">
                    {bmFilter !== 'all' ? 'Try switching the visibility filter.' : 'Add your first link or import Chrome/Firefox bookmarks.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Select All + Bulk Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-base-content/75 select-none">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        className="checkbox checkbox-xs checkbox-primary"
                      />
                      <span>
                        {allFilteredSelected ? 'Deselect all' : `Select all (${filteredBookmarks.length})`}
                      </span>
                    </label>
                    {selectedIdsArray.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedBmIds(new Set())}
                        className="link link-hover text-xs text-base-content/60"
                      >
                        Clear selection ({selectedIdsArray.length})
                      </button>
                    )}
                  </div>

                  {selectedIdsArray.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-primary/10 border border-primary/30 px-3.5 py-2.5">
                      <span className="text-xs font-bold text-primary">
                        {selectedIdsArray.length} selected
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isApproved && (
                          <>
                            <button
                              type="button"
                              disabled={bulkUpdateBmMutation.isPending}
                              onClick={() =>
                                bulkUpdateBmMutation.mutate({ ids: selectedIdsArray, visibility: 'public' })
                              }
                              className="btn btn-xs btn-primary gap-1"
                            >
                              <Eye className="w-3 h-3" /> Public
                            </button>
                            <button
                              type="button"
                              disabled={bulkUpdateBmMutation.isPending}
                              onClick={() =>
                                bulkUpdateBmMutation.mutate({ ids: selectedIdsArray, visibility: 'private' })
                              }
                              className="btn btn-xs btn-neutral gap-1"
                            >
                              Private
                            </button>
                            <button
                              type="button"
                              disabled={bulkUpdateBmMutation.isPending}
                              onClick={() =>
                                bulkUpdateBmMutation.mutate({ ids: selectedIdsArray, visibility: 'vault' })
                              }
                              className="btn btn-xs btn-outline btn-error gap-1"
                            >
                              <Lock className="w-3 h-3" /> Vault
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={bulkDeleteBmMutation.isPending}
                          onClick={() => setBulkDeleteOpen(true)}
                          className="btn btn-xs btn-error text-white gap-1"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {filteredBookmarks.map((bm) => {
                      const isSelected = selectedBmIds.has(bm.id);
                      return (
                        <div
                          key={bm.id}
                          className={`rounded-2xl bg-base-100 border p-4 flex items-center gap-3 transition-all ${
                            isSelected
                              ? 'border-primary ring-1 ring-primary/30 bg-primary/5'
                              : 'border-base-200 hover:border-secondary/40'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectBm(bm.id)}
                            aria-label={`Select ${bm.title || bm.url}`}
                            className="checkbox checkbox-xs checkbox-primary shrink-0"
                          />
                          <img
                            src={bm.icon || '/icons/icon-192.png'}
                            alt=""
                            className="w-9 h-9 rounded-xl bg-base-200 border border-base-300/60 object-contain p-1 shrink-0"
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.src = '/icons/icon-192.png';
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <a
                              href={bm.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-sm truncate block hover:text-secondary transition-colors"
                            >
                              {bm.title || bm.url}
                            </a>
                            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                              {bm.is_protected ? (
                                <span className="badge badge-error badge-xs gap-0.5">
                                  <Lock className="w-2.5 h-2.5" /> Vault
                                </span>
                              ) : bm.is_public ? (
                                <span className="badge badge-primary badge-xs">Public</span>
                              ) : (
                                <span className="badge badge-ghost badge-xs">Private</span>
                              )}
                              {bm.category && (
                                <span className="badge badge-outline badge-xs">{bm.category}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {isApproved && (
                              <button
                                type="button"
                                onClick={() => openEditBookmark(bm)}
                                className="btn btn-ghost btn-circle btn-xs"
                                title="Edit bookmark"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteBmTarget(bm)}
                              className="btn btn-ghost btn-circle btn-xs text-error/70 hover:text-error hover:bg-error/10"
                              title="Delete bookmark"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Edit App Modal */}
      {editingApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !updateAppMutation.isPending) setEditingApp(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData();
              fd.append('title', editTitle.trim());
              if (editFile) fd.append('htmlFile', editFile);
              updateAppMutation.mutate({ slug: editingApp.slug, formData: fd });
            }}
            className="w-full max-w-md rounded-2xl bg-base-100 border border-base-300 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Edit Deployment</h3>
              <button
                type="button"
                onClick={() => setEditingApp(null)}
                className="btn btn-ghost btn-circle btn-xs"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="badge badge-ghost font-mono text-xs">/sites/{editingApp.slug}/</div>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                Title
              </span>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="input input-bordered input-sm w-full"
              />
            </label>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                Replace HTML File (optional)
              </span>
              <input
                type="file"
                accept=".html,.htm"
                onChange={(e) => setEditFile(e.target.files?.[0] || null)}
                className="file-input file-input-bordered file-input-sm w-full"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingApp(null)} className="btn btn-ghost btn-sm">
                Cancel
              </button>
              <button type="submit" disabled={updateAppMutation.isPending} className="btn btn-primary btn-sm">
                {updateAppMutation.isPending && <span className="loading loading-spinner loading-xs" />}
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Bookmark Modal */}
      {editingBm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !updateBmMutation.isPending) setEditingBm(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const isProtected = editBmForm.visibility === 'vault';
              const isPublic = editBmForm.visibility === 'public';
              updateBmMutation.mutate({
                id: editingBm.id,
                payload: {
                  url: editBmForm.url.trim(),
                  title: editBmForm.title.trim(),
                  icon: editBmForm.icon.trim(),
                  category: editBmForm.category.trim(),
                  isPublic,
                  isProtected
                }
              });
            }}
            className="w-full max-w-md rounded-2xl bg-base-100 border border-base-300 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Edit Bookmark</h3>
              <button
                type="button"
                onClick={() => setEditingBm(null)}
                className="btn btn-ghost btn-circle btn-xs"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                URL
              </span>
              <input
                type="url"
                required
                value={editBmForm.url}
                onChange={(e) => setEditBmForm((f) => ({ ...f, url: e.target.value }))}
                className="input input-bordered input-sm w-full"
              />
            </label>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                Title
              </span>
              <input
                type="text"
                maxLength={120}
                value={editBmForm.title}
                onChange={(e) => setEditBmForm((f) => ({ ...f, title: e.target.value }))}
                className="input input-bordered input-sm w-full"
              />
            </label>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                Category
              </span>
              <input
                type="text"
                maxLength={40}
                value={editBmForm.category}
                onChange={(e) => setEditBmForm((f) => ({ ...f, category: e.target.value }))}
                placeholder="e.g. Dev, Tools"
                className="input input-bordered input-sm w-full"
              />
            </label>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                Icon URL
              </span>
              <div className="flex items-center gap-2">
                <img
                  src={editBmForm.icon || '/icons/icon-192.png'}
                  alt=""
                  className="w-8 h-8 rounded-lg border border-base-300 object-contain bg-base-200 p-0.5 shrink-0"
                  onError={(e) => {
                    e.currentTarget.src = '/icons/icon-192.png';
                  }}
                />
                <input
                  type="text"
                  value={editBmForm.icon}
                  onChange={(e) => setEditBmForm((f) => ({ ...f, icon: e.target.value }))}
                  placeholder="https://.../favicon.ico"
                  className="input input-bordered input-sm w-full text-xs"
                />
              </div>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {['public', 'private', 'vault'].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setEditBmForm((f) => ({ ...f, visibility: v }))}
                  className={`btn btn-xs capitalize ${
                    editBmForm.visibility === v
                      ? v === 'vault'
                        ? 'btn-error text-white'
                        : 'btn-primary'
                      : 'btn-outline border-base-300'
                  }`}
                >
                  {v === 'vault' ? 'PIN Vault' : v}
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingBm(null)} className="btn btn-ghost btn-sm">
                Cancel
              </button>
              <button type="submit" disabled={updateBmMutation.isPending} className="btn btn-primary btn-sm">
                {updateBmMutation.isPending && <span className="loading loading-spinner loading-xs" />}
                Save Bookmark
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteAppTarget)}
        title={`Delete "${deleteAppTarget?.title || deleteAppTarget?.slug}"?`}
        description="This permanently removes the live site and deletes its files from disk."
        confirmLabel="Delete App"
        loading={deleteAppMutation.isPending}
        onCancel={() => setDeleteAppTarget(null)}
        onConfirm={() => deleteAppMutation.mutate(deleteAppTarget.slug)}
      />

      {/* Edit Bookmark Modal */}
      {editingBm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !updateBmMutation.isPending) setEditingBm(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const isProtected = editBmForm.visibility === 'vault';
              const isPublic = editBmForm.visibility === 'public';
              updateBmMutation.mutate({
                id: editingBm.id,
                payload: {
                  url: editBmForm.url.trim(),
                  title: editBmForm.title.trim(),
                  icon: editBmForm.icon.trim(),
                  category: editBmForm.category.trim(),
                  isPublic,
                  isProtected
                }
              });
            }}
            className="w-full max-w-md rounded-2xl bg-base-100 border border-base-300 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Edit Bookmark</h3>
              <button
                type="button"
                onClick={() => setEditingBm(null)}
                className="btn btn-ghost btn-circle btn-xs"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                URL
              </span>
              <input
                type="url"
                required
                value={editBmForm.url}
                onChange={(e) => setEditBmForm((f) => ({ ...f, url: e.target.value }))}
                className="input input-bordered input-sm w-full"
              />
            </label>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                Title
              </span>
              <input
                type="text"
                maxLength={120}
                value={editBmForm.title}
                onChange={(e) => setEditBmForm((f) => ({ ...f, title: e.target.value }))}
                className="input input-bordered input-sm w-full"
              />
            </label>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                Category
              </span>
              <input
                type="text"
                maxLength={40}
                value={editBmForm.category}
                onChange={(e) => setEditBmForm((f) => ({ ...f, category: e.target.value }))}
                placeholder="e.g. Dev, Tools"
                className="input input-bordered input-sm w-full"
              />
            </label>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                Icon URL
              </span>
              <div className="flex items-center gap-2">
                <img
                  src={editBmForm.icon || '/icons/icon-192.png'}
                  alt=""
                  className="w-8 h-8 rounded-lg border border-base-300 object-contain bg-base-200 p-0.5 shrink-0"
                  onError={(e) => {
                    e.currentTarget.src = '/icons/icon-192.png';
                  }}
                />
                <input
                  type="text"
                  value={editBmForm.icon}
                  onChange={(e) => setEditBmForm((f) => ({ ...f, icon: e.target.value }))}
                  placeholder="https://.../favicon.ico"
                  className="input input-bordered input-sm w-full text-xs"
                />
              </div>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {['public', 'private', 'vault'].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setEditBmForm((f) => ({ ...f, visibility: v }))}
                  className={`btn btn-xs capitalize ${
                    editBmForm.visibility === v
                      ? v === 'vault'
                        ? 'btn-error text-white'
                        : 'btn-primary'
                      : 'btn-outline border-base-300'
                  }`}
                >
                  {v === 'vault' ? 'PIN Vault' : v}
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingBm(null)} className="btn btn-ghost btn-sm">
                Cancel
              </button>
              <button type="submit" disabled={updateBmMutation.isPending} className="btn btn-primary btn-sm">
                {updateBmMutation.isPending && <span className="loading loading-spinner loading-xs" />}
                Save Bookmark
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteBmTarget)}
        title="Delete bookmark?"
        description={`Remove "${deleteBmTarget?.title || deleteBmTarget?.url}" from your bookmarks?`}
        confirmLabel="Delete"
        loading={deleteBmMutation.isPending}
        onCancel={() => setDeleteBmTarget(null)}
        onConfirm={() => deleteBmMutation.mutate(deleteBmTarget.id)}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        title={`Delete ${selectedIdsArray.length} bookmark(s)?`}
        description="This permanently removes all selected bookmarks. This action cannot be undone."
        confirmLabel={`Delete ${selectedIdsArray.length}`}
        loading={bulkDeleteBmMutation.isPending}
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={() => bulkDeleteBmMutation.mutate(selectedIdsArray)}
      />
    </AppShell>
  );
};

export default DashboardPage;
