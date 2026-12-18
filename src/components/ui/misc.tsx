import type { ReactNode } from 'react';
import type { BookingStatus } from '../../../shared/constants';
import { Button, Spinner } from './Button';

const STATUS: Record<BookingStatus, { label: string; className: string; icon: ReactNode }> = {
  confirmed: {
    label: 'Confirmed',
    className: 'bg-juniper-tint text-juniper',
    icon: <circle cx="6" cy="6" r="3.5" fill="currentColor" />,
  },
  completed: {
    label: 'Completed',
    className: 'bg-[#eef1f4] text-[#374151]',
    icon: <path d="M2.5 6.5l2.2 2.2L9.5 3.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />,
  },
  no_show: {
    label: 'No-show',
    className: 'bg-amber-tint text-[#7a4a05]',
    icon: <path d="M6 2.5v4.2M6 9v.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />,
  },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-danger-tint text-danger',
    icon: <path d="M3.2 3.2l5.6 5.6M8.8 3.2L3.2 8.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />,
  },
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${s.className}`}>
      <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
        {s.icon}
      </svg>
      {s.label}
    </span>
  );
}

export function StaffDot({ color, className = 'size-2.5' }: { color: string; className?: string }) {
  return <span className={`inline-block shrink-0 rounded-full ${className}`} style={{ backgroundColor: color }} aria-hidden="true" />;
}

export function LoadingBlock({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-16 text-sm font-medium text-ink-muted" role="status">
      <Spinner className="size-5 text-juniper" />
      {label}
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="surface flex flex-col items-start gap-3 p-5">
      <p className="font-semibold text-danger">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <svg viewBox="0 0 48 48" className="mb-1 size-11 text-juniper" aria-hidden="true">
        <rect x="6" y="10" width="36" height="6" rx="3" fill="currentColor" opacity=".18" />
        <rect x="6" y="21" width="24" height="6" rx="3" fill="#f2a93b" />
        <rect x="6" y="32" width="30" height="6" rx="3" fill="currentColor" opacity=".18" />
      </svg>
      <p className="font-bold">{title}</p>
      {children && <div className="max-w-sm text-sm text-ink-muted">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="sr-only">{children}</span>;
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-extrabold tracking-tight ${className}`}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="#1F5F4A" />
        <rect x="7" y="9" width="18" height="4" rx="2" fill="#FAFAF7" />
        <rect x="7" y="15" width="11" height="4" rx="2" fill="#F2A93B" />
        <rect x="7" y="21" width="14" height="4" rx="2" fill="#FAFAF7" opacity=".55" />
      </svg>
      Slotwise
    </span>
  );
}
