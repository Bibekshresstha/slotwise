import { useQuery } from '@tanstack/react-query';
import { Fragment, type ReactNode, useState } from 'react';
import type { BookingDto, DashboardSummary } from '../../../shared/types';
import { BookingDrawer } from '../../components/dashboard/BookingDrawer';
import { CountUp } from '../../components/dashboard/CountUp';
import { WeeklyChart } from '../../components/dashboard/WeeklyChart';
import { buttonClass } from '../../components/ui/Button';
import { EmptyState, ErrorBlock, LoadingBlock, StatusBadge } from '../../components/ui/misc';
import { api } from '../../lib/api';
import { useNow } from '../../lib/hooks';
import { formatPlainDate } from '../../lib/dates';
import { formatMoney, formatTime, plural, zoneName } from '../../lib/format';
import { keys, useBusiness } from '../../lib/queries';

export default function Home() {
  const business = useBusiness();
  const summary = useQuery({
    queryKey: keys.summary,
    queryFn: () => api<DashboardSummary>('/dashboard/summary'),
    refetchInterval: 60_000,
  });
  const [open, setOpen] = useState<BookingDto | null>(null);

  if (summary.isPending) return <LoadingBlock label="Loading today" />;
  if (summary.error) return <ErrorBlock message={summary.error.message} onRetry={() => void summary.refetch()} />;
  const { today, stats, weekly, timezone } = summary.data;
  const delta = stats.weekBookings - stats.prevWeekBookings;

  return (
    <>
      <title>{`Today | ${business.name}`}</title>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Today</h1>
          <p className="mt-1 text-ink-muted">
            {formatPlainDate(today.date, { weekday: 'long', month: 'long', day: 'numeric' })}, {zoneName(timezone)}
          </p>
        </div>
      </div>

      <section aria-label="This week at a glance" className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-surface)] border border-line bg-line lg:grid-cols-4">
        <Stat
          label="Bookings this week"
          value={<CountUp id="week" value={stats.weekBookings} format={(n) => String(Math.round(n))} />}
          note={stats.prevWeekBookings === 0 && delta === 0 ? 'Same as last week' : `${delta >= 0 ? '+' : ''}${delta} vs last week`}
        />
        <Stat
          label="Expected revenue this week"
          value={<CountUp id="revenue" value={stats.weekRevenueCents} format={(n) => formatMoney(Math.round(n / 100) * 100)} />}
          note="Confirmed and completed"
        />
        <Stat
          label="No-show rate, 30 days"
          value={
            stats.noShowRate === null ? 'None yet' : <CountUp id="noshow" value={stats.noShowRate * 100} format={(n) => `${Math.round(n)}%`} />
          }
          note={stats.noShowSample ? `Of ${plural(stats.noShowSample, 'finished appointment')}` : 'No finished appointments'}
        />
        <Stat label="Upcoming" value={<CountUp id="upcoming" value={stats.upcomingCount} format={(n) => String(Math.round(n))} />} note="Confirmed, from now on" />
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section aria-labelledby="today-heading" className="surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h2 id="today-heading" className="font-bold">
              {plural(today.bookings.length, 'appointment')} today
            </h2>
          </div>
          {today.bookings.length === 0 ? (
            <EmptyState
              title="Nothing booked today"
              action={
                <a className={buttonClass('secondary', 'sm')} href={`/b/${business.slug}`} target="_blank" rel="noreferrer">
                  Open your booking page
                </a>
              }
            >
              Share your booking page so customers can pick a time.
            </EmptyState>
          ) : (
            <Timeline bookings={today.bookings} timezone={timezone} onOpen={setOpen} />
          )}
        </section>

        <div className="flex flex-col gap-6">
          <section aria-label="Bookings per week chart" className="surface p-5">
            <WeeklyChart data={weekly} />
          </section>
          <section aria-labelledby="share-heading" className="rounded-[var(--radius-surface)] bg-juniper p-5 text-white on-dark">
            <h2 id="share-heading" className="font-bold">
              Your booking page
            </h2>
            <p className="mt-1 text-sm text-white/80">Customers pick a service, a person and a time. New bookings show up here.</p>
            <a
              href={`/b/${business.slug}`}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex h-10 items-center rounded-[var(--radius-control)] bg-white px-3.5 text-sm font-bold text-juniper hover:bg-juniper-tint"
            >
              Open /b/{business.slug}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </section>
        </div>
      </div>
      <BookingDrawer booking={open} timezone={timezone} onClose={() => setOpen(null)} />
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return (
    <div className="bg-surface px-4 py-4 sm:px-5">
      <p className="text-[0.8125rem] font-semibold text-ink-muted">{label}</p>
      <p className="mt-1 text-[1.75rem] font-extrabold leading-tight tracking-tight tabular-nums">{value}</p>
      <p className="mt-0.5 text-[0.8125rem] text-ink-subtle">{note}</p>
    </div>
  );
}

function Timeline({ bookings, timezone, onOpen }: { bookings: BookingDto[]; timezone: string; onOpen: (b: BookingDto) => void }) {
  const now = useNow();
  const nowIndex = bookings.findIndex((b) => new Date(b.start).getTime() > now);
  const marker = nowIndex === -1 ? bookings.length : nowIndex;
  return (
    <ol className="flex flex-col px-3 py-3">
      {bookings.map((b, i) => {
        const past = new Date(b.end).getTime() <= now;
        return (
          <Fragment key={b.id}>
            {i === marker && <NowMarker now={now} timezone={timezone} />}
            <li>
              <button
                type="button"
                onClick={() => onOpen(b)}
                className={`group flex w-full items-center gap-3 rounded-[var(--radius-control)] px-2 py-2.5 text-left hover:bg-canvas ${past ? 'opacity-70' : ''}`}
              >
                <span className="w-[4.5rem] shrink-0 text-right text-[0.9375rem] font-bold tabular-nums">{formatTime(b.start, timezone)}</span>
                <span className="h-10 w-1 shrink-0 rounded-full" style={{ backgroundColor: b.staffColor }} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{b.customer.name}</span>
                  <span className="block truncate text-[0.8125rem] text-ink-muted">
                    {b.serviceName} with {b.staffName}, until {formatTime(b.end, timezone)}
                  </span>
                </span>
                {b.status !== 'confirmed' && <StatusBadge status={b.status} />}
                <span className="hidden text-sm font-semibold tabular-nums text-ink-muted sm:block">{formatMoney(b.priceCents)}</span>
              </button>
            </li>
          </Fragment>
        );
      })}
      {marker === bookings.length && <NowMarker now={now} timezone={timezone} />}
    </ol>
  );
}

function NowMarker({ now, timezone }: { now: number; timezone: string }) {
  return (
    <li className="flex items-center gap-3 px-2 py-1" aria-label={`Now, ${formatTime(new Date(now), timezone)}`}>
      <span className="w-[4.5rem] shrink-0 text-right text-xs font-bold tabular-nums text-[#7a4a05]">{formatTime(new Date(now), timezone)}</span>
      <span className="now-pulse size-2.5 shrink-0 rounded-full bg-amber" aria-hidden="true" />
      <span className="h-0.5 flex-1 rounded bg-amber" aria-hidden="true" />
    </li>
  );
}
