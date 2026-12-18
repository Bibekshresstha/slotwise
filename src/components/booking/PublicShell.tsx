import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { BusinessKind } from '../../../shared/types';
import { Logo } from '../ui/misc';

export function PublicShell({ children, kind }: { children: ReactNode; kind?: BusinessKind }) {
  return (
    <div className="flex min-h-dvh flex-col">
      {(kind === 'demo' || kind === 'sandbox') && (
        <p className="bg-ink px-4 py-2 text-center text-[0.8125rem] font-medium text-white/90">
          Demo business on Slotwise, a portfolio project. Bookings here are test data and delete themselves.
        </p>
      )}
      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        {children}
      </main>
      <footer className="border-t border-line px-4 py-6 text-center text-[0.8125rem] text-ink-subtle">
        <Link to="/" className="inline-flex items-center gap-1.5 font-semibold text-ink-muted hover:text-ink">
          Booking by <Logo className="text-sm text-ink [&>svg]:size-5" />
        </Link>
      </footer>
    </div>
  );
}

export function BusinessHeader({ name, location, description }: { name: string; location?: string; description?: string }) {
  return (
    <header className="mb-6 sm:mb-8">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-[var(--radius-surface)] bg-juniper text-lg font-extrabold text-white"
        >
          {name
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0])
            .join('')}
        </span>
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">{name}</h1>
          {location && <p className="text-sm text-ink-muted">{location}</p>}
        </div>
      </div>
      {description && <p className="mt-3 max-w-prose text-[0.9375rem] text-ink-muted">{description}</p>}
    </header>
  );
}
