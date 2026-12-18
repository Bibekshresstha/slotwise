import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useNavigate, useNavigation } from 'react-router';
import type { BusinessDto, UserDto } from '../../shared/types';
import { Dialog } from '../components/ui/Dialog';
import { LoadingBlock, Logo } from '../components/ui/misc';
import { ApiError, api } from '../lib/api';
import { useMe } from '../lib/queries';

const NAV: { to: string; label: string; icon: ReactNode; end?: boolean }[] = [
  { to: '/app', label: 'Today', end: true, icon: <path d="M4 5h12M4 10h8M4 15h10" /> },
  { to: '/app/calendar', label: 'Calendar', icon: <path d="M4 6.5h12M6.5 3v3M13.5 3v3M4.5 5h11v11h-11z" /> },
  { to: '/app/bookings', label: 'Bookings', icon: <path d="M5 4h10v12H5zM8 8h4M8 11h4" /> },
  { to: '/app/services', label: 'Services', icon: <path d="M6 4.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM6 11.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM7.6 7.6L15.5 15M7.6 12.4L15.5 5" /> },
  { to: '/app/staff', label: 'Staff', icon: <path d="M10 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4.5 16.5c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5" /> },
  { to: '/app/settings', label: 'Settings', icon: <path d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM10 3v2M10 15v2M3 10h2M15 10h2M5 5l1.4 1.4M13.6 13.6L15 15M5 15l1.4-1.4M13.6 6.4L15 5" /> },
];

export default function AppLayout() {
  const me = useMe();
  if (me.isPending) return <LoadingBlock label="Opening your dashboard" />;
  if (me.error) {
    const expired = me.error instanceof ApiError && ['SESSION_EXPIRED', 'SANDBOX_EXPIRED'].includes(me.error.code);
    return <Navigate to={expired ? '/login?reason=expired' : '/login'} replace />;
  }
  if (!me.data.business) return <Navigate to="/onboarding" replace />;
  return <Shell user={me.data.user} business={me.data.business} />;
}

function Shell({ user, business }: { user: UserDto; business: BusinessDto }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const navigation = useNavigation();

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-white">
        Skip to content
      </a>
      {navigation.state === 'loading' && <div className="fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-amber" aria-hidden="true" />}

      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-canvas px-3 py-5 lg:flex">
        <SidebarContent user={user} business={business} />
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-canvas/95 px-4 py-3 backdrop-blur lg:hidden">
          <Link to="/app" aria-label="Slotwise dashboard">
            <Logo />
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-sm font-semibold"
            aria-haspopup="dialog"
          >
            <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
              <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            Menu
          </button>
        </header>

        {business.kind === 'sandbox' && <SandboxBanner business={business} />}

        <main id="main" tabIndex={-1} className="mx-auto max-w-[84rem] px-4 pb-16 pt-6 outline-none sm:px-6 lg:px-10 lg:pt-8">
          <Outlet />
        </main>
      </div>

      <Dialog open={menuOpen} onClose={() => setMenuOpen(false)} title={business.name} variant="drawer">
        <SidebarContent user={user} business={business} compact onNavigate={() => setMenuOpen(false)} />
      </Dialog>
    </div>
  );
}

function SidebarContent({ user, business, compact, onNavigate }: { user: UserDto; business: BusinessDto; compact?: boolean; onNavigate?: () => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const logout = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      client.clear();
      navigate('/');
    },
  });
  return (
    <div className="flex h-full flex-col">
      {!compact && (
        <div className="mb-6 px-2">
          <Link to="/app" aria-label="Slotwise dashboard">
            <Logo />
          </Link>
          <p className="mt-5 truncate font-bold">{business.name}</p>
          <a
            href={`/b/${business.slug}`}
            target="_blank"
            rel="noreferrer"
            className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-[0.8125rem] font-semibold text-juniper underline-offset-2 hover:underline"
          >
            /b/{business.slug}
            <span className="sr-only"> (your booking page, opens in a new tab)</span>
            <svg viewBox="0 0 16 16" className="size-3 shrink-0" aria-hidden="true">
              <path d="M6 3h7v7M13 3L5.5 10.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </a>
        </div>
      )}
      <nav aria-label="Dashboard">
        <ul className="flex flex-col gap-0.5">
          {NAV.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `flex h-10 items-center gap-3 rounded-[var(--radius-control)] px-2.5 text-[0.9375rem] font-semibold transition-colors ${
                    isActive ? 'bg-juniper text-white' : 'text-ink-muted hover:bg-ink/5 hover:text-ink'
                  }`
                }
              >
                <svg viewBox="0 0 20 20" className="size-[1.125rem] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {item.icon}
                </svg>
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {compact && (
        <a href={`/b/${business.slug}`} target="_blank" rel="noreferrer" className="mt-4 px-2.5 text-sm font-semibold text-juniper">
          Open booking page /b/{business.slug}
        </a>
      )}
      <div className="mt-auto border-t border-line px-2 pt-4">
        <p className="truncate text-sm font-semibold">{user.name}</p>
        <p className="truncate text-[0.8125rem] text-ink-subtle">{user.isSandbox ? 'Demo owner' : user.email}</p>
        <button
          type="button"
          onClick={() => logout.mutate()}
          className="mt-3 text-sm font-semibold text-ink-muted underline-offset-2 hover:text-ink hover:underline"
        >
          {user.isSandbox ? 'Leave demo' : 'Log out'}
        </button>
      </div>
    </div>
  );
}

function SandboxBanner({ business }: { business: BusinessDto }) {
  const expires = business.expiresAt
    ? new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(business.expiresAt))
    : null;
  return (
    <div className="border-b border-amber/60 bg-amber-tint">
      <div className="mx-auto flex max-w-[84rem] flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2.5 text-sm sm:px-6 lg:px-10">
        <p className="font-semibold text-ink">
          This is your private sandbox. It deletes itself in 24 hours.
          {expires && <span className="font-normal text-ink-muted"> (around {expires}, your time)</span>}
        </p>
        <a
          href={`/b/${business.slug}`}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-juniper underline underline-offset-2 hover:text-juniper-dark"
        >
          Book as a customer on your booking page
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </div>
  );
}
