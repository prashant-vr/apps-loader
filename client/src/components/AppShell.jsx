import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Home,
  LayoutDashboard,
  Code2,
  Shield,
  LogOut,
  LogIn,
  Sun,
  Moon,
  Search,
  Lock,
  Download
} from 'lucide-react';
import { toast } from 'sonner';
import AppLogo from './AppLogo.jsx';
import CommandPalette from './CommandPalette.jsx';
import PinModal from './PinModal.jsx';
import { useAuth } from '../hooks/useAuth.jsx';
import { useTheme } from '../hooks/useTheme.jsx';
import { useInstallPrompt } from '../hooks/useInstallPrompt.js';

export const AppShell = ({ children, apps = [], bookmarks = [], fullWidth = false }) => {
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { canInstall, promptInstall } = useInstallPrompt();
  const navigate = useNavigate();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    toast.success('Signed out');
    navigate('/');
  };

  const navClass = ({ isActive }) =>
    `btn btn-sm gap-1.5 font-medium ${isActive ? 'btn-primary shadow-sm' : 'btn-ghost text-base-content/75 hover:text-base-content'}`;

  const mobileNavClass = ({ isActive }) =>
    `flex flex-col items-center justify-center gap-0.5 flex-1 py-2 text-[11px] font-medium transition-colors ${
      isActive ? 'text-primary' : 'text-base-content/55 hover:text-base-content'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-base-200/40 text-base-content">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-base-100/85 backdrop-blur-md border-b border-base-200 safe-top">
        <div className={`${fullWidth ? 'px-3 sm:px-5' : 'max-w-7xl mx-auto px-4 sm:px-6'} h-15 flex items-center justify-between gap-2`}>
          <div className="flex items-center gap-5 min-w-0">
            <Link to="/" className="shrink-0">
              <AppLogo size="sm" />
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              <NavLink to="/" end className={navClass}>
                <Home className="w-4 h-4" />
                Hub
              </NavLink>
              {user && (
                <>
                  <NavLink to="/dashboard" className={navClass}>
                    <LayoutDashboard className="w-4 h-4" />
                    Dashboard
                  </NavLink>
                  <NavLink to="/fiddle" className={navClass}>
                    <Code2 className="w-4 h-4" />
                    Studio
                  </NavLink>
                  {user.role === 'admin' && (
                    <NavLink to="/admin" className={navClass}>
                      <Shield className="w-4 h-4" />
                      Admin
                    </NavLink>
                  )}
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="btn btn-ghost btn-sm gap-2 text-base-content/65 hover:text-base-content border border-base-300/70 bg-base-200/40 hidden sm:inline-flex"
              title="Command Palette (Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="text-xs font-normal hidden lg:inline">Quick search...</span>
              <kbd className="kbd kbd-xs opacity-60">Ctrl K</kbd>
            </button>

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="btn btn-ghost btn-circle btn-sm sm:hidden"
              aria-label="Search"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setPinOpen(true)}
              className="btn btn-ghost btn-circle btn-sm text-error/80 hover:text-error hover:bg-error/10"
              title="Unlock Protected Vault"
              aria-label="Unlock Protected Vault"
            >
              <Lock className="w-4 h-4" />
            </button>

            {canInstall && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await promptInstall();
                  if (ok) toast.success('Apps Loader installed!');
                }}
                className="btn btn-primary btn-outline btn-xs sm:btn-sm gap-1.5"
                title="Install as App"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Install</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-ghost btn-circle btn-sm"
              title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
              aria-label="Toggle theme"
            >
              {isDark ? <Sun className="w-4 h-4 text-warning" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? (
              <div className="dropdown dropdown-end">
                <button
                  type="button"
                  tabIndex={0}
                  className="btn btn-ghost btn-sm gap-2 pl-1.5 pr-2.5 rounded-full border border-base-300/60"
                >
                  <span className="w-6 h-6 rounded-full bg-primary text-primary-content text-xs font-bold flex items-center justify-center">
                    {(user.username || 'U').charAt(0).toUpperCase()}
                  </span>
                  <span className="text-xs font-semibold hidden sm:inline max-w-[90px] truncate">
                    {user.username}
                  </span>
                </button>
                <ul
                  tabIndex={0}
                  className="dropdown-content menu bg-base-100 border border-base-300 rounded-xl z-40 mt-2 w-48 p-1.5 shadow-xl text-sm"
                >
                  <li className="menu-title px-3 py-1.5 text-xs">
                    Signed in as <span className="font-bold text-base-content">{user.username}</span>
                  </li>
                  <li>
                    <Link to="/dashboard">
                      <LayoutDashboard className="w-4 h-4" /> Dashboard
                    </Link>
                  </li>
                  <li>
                    <Link to="/fiddle">
                      <Code2 className="w-4 h-4" /> Code Studio
                    </Link>
                  </li>
                  {user.role === 'admin' && (
                    <li>
                      <Link to="/admin">
                        <Shield className="w-4 h-4" /> Admin Center
                      </Link>
                    </li>
                  )}
                  <li className="border-t border-base-200 mt-1 pt-1">
                    <button type="button" onClick={handleLogout} className="text-error">
                      <LogOut className="w-4 h-4" /> Sign out
                    </button>
                  </li>
                </ul>
              </div>
            ) : (
              <Link to="/login" className="btn btn-primary btn-sm gap-1.5">
                <LogIn className="w-4 h-4" />
                <span className="hidden sm:inline">Sign In</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-20 md:pb-8">{children}</main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-base-100/95 backdrop-blur-md border-t border-base-200 flex items-center safe-bottom">
        <NavLink to="/" end className={mobileNavClass}>
          <Home className="w-5 h-5" />
          <span>Hub</span>
        </NavLink>
        {user ? (
          <>
            <NavLink to="/dashboard" className={mobileNavClass}>
              <LayoutDashboard className="w-5 h-5" />
              <span>Dashboard</span>
            </NavLink>
            <NavLink to="/fiddle" className={mobileNavClass}>
              <Code2 className="w-5 h-5" />
              <span>Studio</span>
            </NavLink>
            {user.role === 'admin' && (
              <NavLink to="/admin" className={mobileNavClass}>
                <Shield className="w-5 h-5" />
                <span>Admin</span>
              </NavLink>
            )}
          </>
        ) : (
          <NavLink to="/login" className={mobileNavClass}>
            <LogIn className="w-5 h-5" />
            <span>Sign In</span>
          </NavLink>
        )}
      </nav>

      <CommandPalette
        open={cmdOpen}
        onOpenChange={setCmdOpen}
        apps={apps}
        bookmarks={bookmarks}
        onOpenPin={() => setPinOpen(true)}
      />
      <PinModal open={pinOpen} onClose={() => setPinOpen(false)} />
    </div>
  );
};

export default AppShell;
