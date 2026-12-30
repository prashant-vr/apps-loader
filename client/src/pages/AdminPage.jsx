import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Shield,
  Users,
  Globe,
  Star,
  Trash2,
  CheckCircle2,
  Clock,
  Search,
  Settings,
  ExternalLink
} from 'lucide-react';
import { toast } from 'sonner';
import AppShell from '../components/AppShell.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { TableSkeleton } from '../components/Skeletons.jsx';
import { adminApi } from '../api/endpoints.js';

const AdminPage = () => {
  const queryClient = useQueryClient();
  const [userSearch, setUserSearch] = useState('');
  const [appSearch, setAppSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: adminApi.overview
  });

  const users = data?.users || [];
  const apps = data?.apps || [];
  const autoApprove = Boolean(data?.autoApprove);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
    queryClient.invalidateQueries({ queryKey: ['hub'] });
  };

  const toggleAutoApprove = useMutation({
    mutationFn: (next) => adminApi.setSettings(next),
    onSuccess: (_res, next) => {
      toast.success(`Auto-approve ${next ? 'enabled' : 'disabled'}`);
      invalidate();
    },
    onError: (err) => toast.error(err.message)
  });

  const toggleUserApproval = useMutation({
    mutationFn: ({ id, isApproved }) => adminApi.setUserApproval(id, isApproved),
    onSuccess: (_res, vars) => {
      toast.success(vars.isApproved ? 'User approved' : 'User access revoked');
      invalidate();
    },
    onError: (err) => toast.error(err.message)
  });

  const toggleFeatured = useMutation({
    mutationFn: ({ id, isFeatured }) => adminApi.setAppFeatured(id, isFeatured),
    onSuccess: (_res, vars) => {
      toast.success(vars.isFeatured ? 'Added to Hub featured apps' : 'Removed from featured');
      invalidate();
    },
    onError: (err) => toast.error(err.message)
  });

  const deleteApp = useMutation({
    mutationFn: (slug) => adminApi.deleteApp(slug),
    onSuccess: () => {
      toast.success('App permanently deleted');
      setDeleteTarget(null);
      invalidate();
    },
    onError: (err) => toast.error(err.message)
  });

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.username.toLowerCase().includes(q) || u.role.toLowerCase().includes(q));
  }, [users, userSearch]);

  const filteredApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) =>
        (a.title || '').toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q) ||
        (a.author || '').toLowerCase().includes(q)
    );
  }, [apps, appSearch]);

  const pendingCount = users.filter((u) => !u.is_approved).length;
  const featuredCount = apps.filter((a) => a.is_featured).length;

  return (
    <AppShell apps={apps}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
              <Shield className="w-7 h-7 text-primary" /> Admin Control Center
            </h1>
            <p className="text-sm text-base-content/60 mt-1">
              Manage registration policies, user approvals, and featured Hub apps.
            </p>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl bg-base-100 border border-base-200 p-4">
            <div className="text-xs font-semibold text-base-content/55 uppercase tracking-wider">Users</div>
            <div className="text-2xl font-extrabold mt-1">{users.length}</div>
          </div>
          <div className="rounded-2xl bg-base-100 border border-base-200 p-4">
            <div className="text-xs font-semibold text-base-content/55 uppercase tracking-wider">Pending</div>
            <div className={`text-2xl font-extrabold mt-1 ${pendingCount > 0 ? 'text-warning' : ''}`}>
              {pendingCount}
            </div>
          </div>
          <div className="rounded-2xl bg-base-100 border border-base-200 p-4">
            <div className="text-xs font-semibold text-base-content/55 uppercase tracking-wider">Total Apps</div>
            <div className="text-2xl font-extrabold mt-1">{apps.length}</div>
          </div>
          <div className="rounded-2xl bg-base-100 border border-base-200 p-4">
            <div className="text-xs font-semibold text-base-content/55 uppercase tracking-wider">Featured</div>
            <div className="text-2xl font-extrabold mt-1 text-primary">{featuredCount}</div>
          </div>
        </div>

        {/* System Policy */}
        <section className="rounded-2xl bg-base-100 border border-base-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-base">Auto-approve new registrations</h2>
              <p className="text-xs text-base-content/60 mt-0.5">
                When enabled, new users can immediately deploy apps and save bookmarks without manual review.
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            className="toggle toggle-primary toggle-lg shrink-0"
            checked={autoApprove}
            disabled={isLoading || toggleAutoApprove.isPending}
            onChange={(e) => toggleAutoApprove.mutate(e.target.checked)}
          />
        </section>

        {/* Users Table */}
        <section className="rounded-2xl bg-base-100 border border-base-200 overflow-hidden">
          <div className="p-5 border-b border-base-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-primary" />
              <h2 className="font-bold text-base">User Accounts</h2>
              <span className="badge badge-ghost badge-sm font-mono">{filteredUsers.length}</span>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-base-content/45 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Filter users..."
                className="input input-bordered input-sm w-full pl-8"
              />
            </div>
          </div>

          {isLoading ? (
            <TableSkeleton rows={4} />
          ) : (
            <div className="overflow-x-auto">
              <table className="table table-zebra text-sm">
                <thead>
                  <tr className="text-xs uppercase text-base-content/60">
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Vault</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div className="flex items-center gap-2.5 font-semibold">
                          <span className="w-8 h-8 rounded-lg bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0">
                            {u.username.charAt(0).toUpperCase()}
                          </span>
                          <span>{u.username}</span>
                        </div>
                      </td>
                      <td>
                        <span className={`badge badge-sm font-mono ${u.role === 'admin' ? 'badge-neutral' : 'badge-ghost'}`}>
                          {u.role}
                        </span>
                      </td>
                      <td>
                        {u.is_approved ? (
                          <span className="badge badge-success badge-sm gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Approved
                          </span>
                        ) : (
                          <span className="badge badge-warning badge-sm gap-1">
                            <Clock className="w-3 h-3" /> Pending
                          </span>
                        )}
                      </td>
                      <td className="text-xs text-base-content/60">{u.has_pin ? 'PIN set' : '—'}</td>
                      <td className="text-right">
                        {u.role !== 'admin' ? (
                          <button
                            type="button"
                            disabled={toggleUserApproval.isPending}
                            onClick={() =>
                              toggleUserApproval.mutate({ id: u.id, isApproved: !u.is_approved })
                            }
                            className={`btn btn-xs ${
                              u.is_approved ? 'btn-ghost text-error hover:bg-error/10' : 'btn-success text-white'
                            }`}
                          >
                            {u.is_approved ? 'Revoke' : 'Approve'}
                          </button>
                        ) : (
                          <span className="text-xs text-base-content/40 italic">Protected</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Apps Table */}
        <section className="rounded-2xl bg-base-100 border border-base-200 overflow-hidden">
          <div className="p-5 border-b border-base-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-secondary" />
              <h2 className="font-bold text-base">All Hosted Apps</h2>
              <span className="badge badge-ghost badge-sm font-mono">{filteredApps.length}</span>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-base-content/45 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder="Filter apps..."
                className="input input-bordered input-sm w-full pl-8"
              />
            </div>
          </div>

          {isLoading ? (
            <TableSkeleton rows={4} />
          ) : (
            <div className="overflow-x-auto">
              <table className="table table-zebra text-sm">
                <thead>
                  <tr className="text-xs uppercase text-base-content/60">
                    <th>App</th>
                    <th>Owner</th>
                    <th>Featured</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredApps.map((app) => (
                    <tr key={app.id}>
                      <td>
                        <div className="font-semibold">{app.title || app.slug}</div>
                        <div className="text-[11px] font-mono text-base-content/50">/sites/{app.slug}/</div>
                      </td>
                      <td className="text-xs text-base-content/75">{app.author}</td>
                      <td>
                        <button
                          type="button"
                          disabled={toggleFeatured.isPending}
                          onClick={() =>
                            toggleFeatured.mutate({ id: app.id, isFeatured: !app.is_featured })
                          }
                          className={`btn btn-xs gap-1 ${
                            app.is_featured ? 'btn-warning text-warning-content' : 'btn-ghost'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${app.is_featured ? 'fill-current' : ''}`} />
                          {app.is_featured ? 'Featured' : 'Feature'}
                        </button>
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <a
                            href={`/sites/${app.slug}/`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-ghost btn-xs btn-circle"
                            title="Open site"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(app)}
                            className="btn btn-ghost btn-xs btn-circle text-error hover:bg-error/10"
                            title="Delete app"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.title || deleteTarget?.slug}"?`}
        description="This permanently removes the hosted site and its HTML file from disk."
        confirmLabel="Delete App"
        loading={deleteApp.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteApp.mutate(deleteTarget.slug)}
      />
    </AppShell>
  );
};

export default AdminPage;
