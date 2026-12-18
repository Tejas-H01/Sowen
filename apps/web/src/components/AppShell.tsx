import type { ReactNode } from 'react';
import { LogOut } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { PRIMARY_NAV_ITEMS } from '../config/navigation';
import { useLogoutMutation } from '../hooks/useAuth';
import { useAuthStore } from '../stores/authStore';
import { ActiveFocusBanner } from './ActiveFocusBanner';
import { OfflineStatusBanner } from './OfflineStatusBanner';
import { useOfflineStore } from '../stores/offlineStore';

export function AppShell({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const pendingOutboxCount = useOfflineStore((s) => s.pendingOutboxCount);
  const conflictCount = useOfflineStore((s) => s.conflictCount);
  const logout = useLogoutMutation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    const unsynced = pendingOutboxCount + conflictCount;
    if (
      unsynced > 0 &&
      !window.confirm(
        `You have ${unsynced} unsynchronized offline change${unsynced === 1 ? '' : 's'}. Signing out clears local offline caches and discards those pending changes. Continue?`,
      )
    ) {
      return;
    }
    await logout.mutateAsync();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#fafaf7] text-stone-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded focus:bg-stone-900 focus:px-3 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to main content
      </a>

      <div className="mx-auto flex min-h-screen max-w-6xl flex-col md:flex-row">
        <aside className="flex flex-col justify-between border-b border-stone-200 bg-white px-4 py-5 md:w-64 md:shrink-0 md:border-r md:border-b-0">
          <div>
            <div className="mb-6">
              <span className="text-lg font-semibold tracking-tight text-stone-900">Sowen</span>
              <p className="text-xs text-stone-500">Manage. Plan. Focus. Grow.</p>
            </div>

            <nav aria-label="Primary" className="flex flex-wrap gap-1 md:flex-col">
              {PRIMARY_NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    [
                      'rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2f5d46]',
                      isActive
                        ? 'bg-[#eef4f0] text-[#234735]'
                        : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900',
                    ].join(' ')
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <ActiveFocusBanner />
            <OfflineStatusBanner />
          </div>

          {user && (
            <div className="mt-6 border-t border-stone-200 pt-4">
              <div className="mb-3 min-w-0">
                <p className="truncate text-sm font-medium text-stone-900">{user.displayName}</p>
                <p className="truncate text-xs text-stone-500">{user.email}</p>
                <p className="truncate text-[11px] text-stone-400">{user.timezone}</p>
              </div>
              <button
                type="button"
                disabled={logout.isPending}
                onClick={handleLogout}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-[#2f5d46] disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {logout.isPending ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          )}
        </aside>

        <main id="main-content" className="flex-1 px-5 py-6 md:px-8 md:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
