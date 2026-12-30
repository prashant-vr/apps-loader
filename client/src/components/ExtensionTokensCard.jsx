import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Puzzle, Plus, Copy, Check, Trash2, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { tokensApi } from '../api/endpoints.js';
import ConfirmDialog from './ConfirmDialog.jsx';

export const ExtensionTokensCard = () => {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [newToken, setNewToken] = useState('');
  const [copied, setCopied] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['tokens'],
    queryFn: tokensApi.list
  });

  const tokens = data?.tokens || [];

  const createMutation = useMutation({
    mutationFn: (label) => tokensApi.create(label),
    onSuccess: (res) => {
      setNewToken(res.token);
      setName('');
      queryClient.invalidateQueries({ queryKey: ['tokens'] });
      toast.success('API token created! Copy it now — it won’t be shown again.');
    },
    onError: (err) => toast.error(err.message)
  });

  const revokeMutation = useMutation({
    mutationFn: (id) => tokensApi.revoke(id),
    onSuccess: () => {
      setRevokeTarget(null);
      queryClient.invalidateQueries({ queryKey: ['tokens'] });
      toast.success('Token revoked');
    },
    onError: (err) => toast.error(err.message)
  });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(newToken);
      setCopied(true);
      toast.success('Token copied');
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error('Copy failed');
    }
  };

  return (
    <div className="rounded-2xl bg-base-100 border border-base-200 shadow-xs p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-bold text-primary">
          <Puzzle className="w-4 h-4" /> Extension API Tokens
        </div>
        <span className="badge badge-ghost badge-xs font-mono">{tokens.length}</span>
      </div>

      <p className="text-[11px] text-base-content/60">
        Connect the Chrome or Firefox extension to{' '}
        <code className="font-mono text-[10px] bg-base-200 px-1 py-0.5 rounded">
          {window.location.origin}
        </code>
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate(name.trim() || 'Browser Extension');
        }}
        className="join w-full"
      >
        <input
          type="text"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Firefox Laptop"
          className="join-item input input-bordered input-sm w-full text-xs"
        />
        <button
          type="submit"
          disabled={createMutation.isPending}
          className="join-item btn btn-primary btn-sm gap-1"
        >
          {createMutation.isPending ? (
            <span className="loading loading-spinner loading-xs" />
          ) : (
            <Plus className="w-3.5 h-3.5" />
          )}
          Create
        </button>
      </form>

      {newToken && (
        <div className="rounded-xl bg-success/10 border border-success/40 p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-success">
            <span>Copy now (shown once)</span>
            <button type="button" onClick={() => setNewToken('')} className="hover:underline">
              Dismiss
            </button>
          </div>
          <div className="join w-full">
            <input
              type="text"
              readOnly
              value={newToken}
              onFocus={(e) => e.target.select()}
              className="join-item input input-bordered input-xs w-full font-mono text-[11px]"
            />
            <button type="button" onClick={handleCopy} className="join-item btn btn-success btn-xs text-white">
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>
        </div>
      )}

      {!isLoading && tokens.length > 0 && (
        <div className="space-y-1.5 pt-1 max-h-48 overflow-y-auto">
          {tokens.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-base-200/50 border border-base-200 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-semibold flex items-center gap-1.5 truncate">
                  <KeyRound className="w-3 h-3 opacity-50 shrink-0" />
                  <span className="truncate">{t.name}</span>
                </div>
                <div className="text-[10px] font-mono text-base-content/50 truncate">
                  {t.token_prefix}
                  {t.last_used_at ? ` • used ${new Date(t.last_used_at).toLocaleDateString()}` : ' • never used'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRevokeTarget(t)}
                className="btn btn-ghost btn-xs btn-circle text-error/70 hover:text-error shrink-0"
                title="Revoke token"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title={`Revoke "${revokeTarget?.name}"?`}
        description="Any browser extension using this token will immediately lose access."
        confirmLabel="Revoke Token"
        loading={revokeMutation.isPending}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => revokeMutation.mutate(revokeTarget.id)}
      />
    </div>
  );
};

export default ExtensionTokensCard;
