import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import {
  Search,
  Home,
  LayoutDashboard,
  Code2,
  Shield,
  Lock,
  Sun,
  Moon,
  ExternalLink,
  Globe,
  Bookmark,
  LogIn
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth.jsx';
import { useTheme } from '../hooks/useTheme.jsx';

export const CommandPalette = ({
  open,
  onOpenChange,
  apps = [],
  bookmarks = [],
  onOpenPin
}) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === 'Escape' && open) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  if (!open) return null;

  const run = (fn) => {
    onOpenChange(false);
    fn();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4 bg-black/50 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
    >
      <div className="w-full max-w-lg rounded-2xl bg-base-100 border border-base-300 shadow-2xl overflow-hidden">
        <Command label="Command Menu">
          <div className="flex items-center gap-2.5 px-4 border-b border-base-200">
            <Search className="w-4 h-4 text-base-content/50 shrink-0" />
            <Command.Input
              autoFocus
              placeholder="Jump to app, bookmark, page, or action..."
              className="w-full h-12 bg-transparent text-sm focus:outline-none text-base-content placeholder:text-base-content/45"
            />
            <kbd className="kbd kbd-xs opacity-60 hidden sm:inline-flex">ESC</kbd>
          </div>

          <Command.List className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
            <Command.Empty className="py-8 text-center text-sm text-base-content/50">
              No matching results found.
            </Command.Empty>

            <Command.Group heading="Navigation">
              <Command.Item
                onSelect={() => run(() => navigate('/'))}
                className="flex items-center gap-2.5 px-3 py-2.5 text-sm"
              >
                <Home className="w-4 h-4" />
                <span>Resource Hub</span>
              </Command.Item>
              {user ? (
                <>
                  <Command.Item
                    onSelect={() => run(() => navigate('/dashboard'))}
                    className="flex items-center gap-2.5 px-3 py-2.5 text-sm"
                  >
                    <LayoutDashboard className="w-4 h-4" />
                    <span>Dashboard</span>
                  </Command.Item>
                  <Command.Item
                    onSelect={() => run(() => navigate('/fiddle'))}
                    className="flex items-center gap-2.5 px-3 py-2.5 text-sm"
                  >
                    <Code2 className="w-4 h-4" />
                    <span>New Code Studio Fiddle</span>
                  </Command.Item>
                  {user.role === 'admin' && (
                    <Command.Item
                      onSelect={() => run(() => navigate('/admin'))}
                      className="flex items-center gap-2.5 px-3 py-2.5 text-sm"
                    >
                      <Shield className="w-4 h-4" />
                      <span>Admin Control Center</span>
                    </Command.Item>
                  )}
                </>
              ) : (
                <Command.Item
                  onSelect={() => run(() => navigate('/login'))}
                  className="flex items-center gap-2.5 px-3 py-2.5 text-sm"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Sign In</span>
                </Command.Item>
              )}
            </Command.Group>

            <Command.Group heading="Actions">
              {onOpenPin && (
                <Command.Item
                  onSelect={() => run(() => onOpenPin())}
                  className="flex items-center gap-2.5 px-3 py-2.5 text-sm"
                >
                  <Lock className="w-4 h-4 text-error" />
                  <span>Unlock Protected Vault</span>
                </Command.Item>
              )}
              <Command.Item
                onSelect={() => run(() => toggleTheme())}
                className="flex items-center gap-2.5 px-3 py-2.5 text-sm"
              >
                {isDark ? <Sun className="w-4 h-4 text-warning" /> : <Moon className="w-4 h-4 text-primary" />}
                <span>Switch to {isDark ? 'Light' : 'Dark'} Theme</span>
              </Command.Item>
            </Command.Group>

            {apps.length > 0 && (
              <Command.Group heading="Hosted Apps">
                {apps.slice(0, 12).map((app) => (
                  <Command.Item
                    key={`app-${app.slug}`}
                    value={`${app.title} ${app.slug}`}
                    onSelect={() => run(() => window.open(`/sites/${app.slug}/`, '_blank', 'noopener,noreferrer'))}
                    className="flex items-center justify-between gap-2.5 px-3 py-2.5 text-sm"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Globe className="w-4 h-4 text-primary shrink-0" />
                      <span className="truncate font-medium">{app.title || app.slug}</span>
                      <span className="text-[11px] font-mono opacity-50 truncate hidden sm:inline">
                        /{app.slug}
                      </span>
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-40 shrink-0" />
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {bookmarks.length > 0 && (
              <Command.Group heading="Bookmarks">
                {bookmarks.slice(0, 15).map((bm) => (
                  <Command.Item
                    key={`bm-${bm.id}`}
                    value={`${bm.title} ${bm.url} ${bm.category || ''}`}
                    onSelect={() => run(() => window.open(bm.url, '_blank', 'noopener,noreferrer'))}
                    className="flex items-center justify-between gap-2.5 px-3 py-2.5 text-sm"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Bookmark className="w-4 h-4 text-secondary shrink-0" />
                      <span className="truncate">{bm.title || bm.url}</span>
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-40 shrink-0" />
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </div>
    </div>
  );
};

export default CommandPalette;
