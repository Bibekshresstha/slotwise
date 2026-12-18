import type { ReactNode } from 'react';
import type { ManageBookingResponse } from '../../../shared/types';
import { formatDateTime, formatDuration, formatMoney, formatTime, zoneCity, zoneName } from '../../lib/format';
import { StatusBadge } from '../ui/misc';

/** The appointment as a ticket: header stub, perforation, details. `drop` plays the arrival. */
export function AppointmentCard({ data, children, drop }: { data: ManageBookingResponse; children?: ReactNode; drop?: boolean }) {
  const { booking, business } = data;
  return (
    <div className={`surface relative overflow-hidden ${drop ? 'ticket-drop' : ''}`}>
      <div className="flex items-start gap-4 border-b border-line bg-juniper-tint/60 px-5 py-4">
        <div className="grid w-16 shrink-0 place-items-center rounded-[var(--radius-control)] bg-surface py-2 text-center shadow-[inset_0_0_0_1px_var(--color-line)]">
          <span className="text-xs font-bold text-danger">
            {new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: business.timezone }).format(new Date(booking.start))}
          </span>
          <span className="text-2xl font-extrabold leading-none tabular-nums">
            {new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone: business.timezone }).format(new Date(booking.start))}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-1 sm:float-right sm:mb-0 sm:ml-3">
            <StatusBadge status={booking.status} />
          </div>
          <p className="text-lg font-extrabold leading-snug">{booking.serviceName}</p>
          <p className="text-[0.9375rem] font-semibold tabular-nums">
            {formatDateTime(booking.start, business.timezone, { hour: undefined, minute: undefined })}, {formatTime(booking.start, business.timezone)} to{' '}
            {formatTime(booking.end, business.timezone)}
          </p>
          <p className="text-[0.8125rem] text-ink-muted">
            {zoneName(business.timezone)} ({zoneCity(business.timezone)})
          </p>
        </div>
      </div>
      <div className="relative h-0" aria-hidden="true">
        <span className="absolute -left-2.5 -top-2.5 size-5 rounded-full border border-line bg-canvas" />
        <span className="absolute -right-2.5 -top-2.5 size-5 rounded-full border border-line bg-canvas" />
        <span className="absolute inset-x-4 top-0 border-t-2 border-dashed border-line" />
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 py-4 text-[0.9375rem] sm:grid-cols-4">
        <Item term="With" value={booking.staffName} />
        <Item term="Length" value={formatDuration(booking.durationMinutes)} />
        <Item term="Price" value={formatMoney(booking.priceCents)} />
        <Item term="Where" value={`${business.name}${business.location ? `, ${business.location}` : ''}`} wide />
      </dl>
      {children}
    </div>
  );
}

function Item({ term, value, wide }: { term: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? 'col-span-2 sm:col-span-1' : ''}>
      <dt className="text-[0.8125rem] text-ink-muted">{term}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
