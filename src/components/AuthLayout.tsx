import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Logo } from './ui/misc';

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-8 sm:py-16">
      <Link to="/" aria-label="Slotwise home" className="mb-8">
        <Logo className="text-lg" />
      </Link>
      <main id="main" className="w-full max-w-md">
        <div className="surface p-6 sm:p-8">
          <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[0.9375rem] text-ink-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-5 text-center text-sm text-ink-muted">{footer}</div>}
      </main>
    </div>
  );
}
