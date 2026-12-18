import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { BookingDto, Paginated } from '../../../shared/types';
import { BookingDrawer } from '../../components/dashboard/BookingDrawer';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select } from '../../components/ui/Field';
import { EmptyState, ErrorBlock, LoadingBlock, StaffDot, StatusBadge } from '../../components/ui/misc';
import { api } from '../../lib/api';
import { formatDay, formatMoney, formatTime } from '../../lib/format';
import { keys, useBusiness, useStaff } from '../../lib/queries';

const STATUSES = [
  ['all', 'All statuses'],
  ['upcoming', 'Upcoming'],
  ['confirmed', 'Confirmed'],
  ['completed', 'Completed'],
  ['no_show', 'No-show'],
  ['cancelled', 'Cancelled'],
] as const;

const PAGE_SIZE = 15;

export default function Bookings() {
  const business = useBusiness();
  const tz = business.timezone;
  const staff = useStaff();
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState<BookingDto | null>(null);
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
  const status = params.get('status') ?? 'all';
  const staffId = params.get('staff') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const q = params.get('q') ?? '';
  const [search, setSearch] = useState(q);

  const update = (patch: Record<string, string>) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        if (!('page' in patch)) next.delete('page');
        return next;
      },
      { replace: true },
    );

  // Debounce typing into the search box.
  useEffect(() => {
    if (search === q) return;
    const id = window.setTimeout(() => update({ q: search }), 300);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const query = { page, pageSize: PAGE_SIZE, status, staffId: staffId || undefined, from: from || undefined, to: to || undefined, q: q || undefined, sort: '-start' };
  const list = useQuery({
    queryKey: keys.bookings(query),
    queryFn: () => api<Paginated<BookingDto>>('/bookings', { query }),
    placeholderData: keepPreviousData,
  });

  const filtersActive = status !== 'all' || staffId || from || to || q;

  return (
    <>
      <title>{`Bookings | ${business.name}`}</title>
      <h1 className="mb-5 text-3xl font-extrabold tracking-tight">Bookings</h1>

      <form role="search" aria-label="Filter bookings" className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]" onSubmit={(e) => e.preventDefault()}>
        <Field label="Search">
          {(c) => <Input {...c} type="search" placeholder="Name, email, phone or service" value={search} onChange={(e) => setSearch(e.target.value)} />}
        </Field>
        <Field label="Status">
          {(c) => (
            <Select {...c} value={status} onChange={(e) => update({ status: e.target.value === 'all' ? '' : e.target.value })}>
              {STATUSES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Staff">
          {(c) => (
            <Select {...c} value={staffId} onChange={(e) => update({ staff: e.target.value })}>
              <option value="">Everyone</option>
              {staff.data?.data.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="From">{(c) => <Input {...c} type="date" value={from} onChange={(e) => update({ from: e.target.value })} />}</Field>
        <Field label="To">{(c) => <Input {...c} type="date" value={to} min={from || undefined} onChange={(e) => update({ to: e.target.value })} />}</Field>
      </form>

      {list.isPending ? (
        <LoadingBlock label="Loading bookings" />
      ) : list.error ? (
        <ErrorBlock message={list.error.message} onRetry={() => void list.refetch()} />
      ) : list.data.data.length === 0 ? (
        <div className="surface">
          <EmptyState
            title={filtersActive ? 'No bookings match these filters' : 'No bookings yet'}
            action={
              filtersActive ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setParams(new URLSearchParams(), { replace: true });
                  }}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          >
            {filtersActive ? 'Try a wider date range or another status.' : 'New bookings from your booking page will appear here.'}
          </EmptyState>
        </div>
      ) : (
        <div className={`surface overflow-hidden transition-opacity ${list.isPlaceholderData ? 'opacity-60' : ''}`} aria-busy={list.isFetching}>
          <table className="hidden w-full text-left text-[0.9375rem] md:table">
            <caption className="sr-only">Bookings, newest first</caption>
            <thead className="border-b border-line bg-canvas text-[0.8125rem] text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">When</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Customer</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Service</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Staff</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Status</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.data.data.map((b) => (
                <tr key={b.id} className="cursor-pointer hover:bg-canvas" onClick={() => setOpen(b)}>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                    <button type="button" className="text-left font-semibold underline-offset-2 hover:underline" onClick={(e) => { e.stopPropagation(); setOpen(b); }}>
                      {formatDay(b.start, tz, { weekday: 'short', month: 'short' })}
                      <span className="block text-[0.8125rem] font-normal text-ink-muted">{formatTime(b.start, tz)}</span>
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <span className="block font-semibold">{b.customer.name}</span>
                    <span className="block text-[0.8125rem] text-ink-muted">{b.customer.email}</span>
                  </td>
                  <td className="px-4 py-3">{b.serviceName}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-2">
                      <StaffDot color={b.staffColor} />
                      {b.staffName}
                    </span>
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={b.status} /></td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(b.priceCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="divide-y divide-line md:hidden">
            {list.data.data.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => setOpen(b)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-canvas">
                  <span className="mt-1 h-9 w-1 shrink-0 rounded-full" style={{ backgroundColor: b.staffColor }} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold">{b.customer.name}</span>
                      <span className="text-sm tabular-nums text-ink-muted">{formatMoney(b.priceCents)}</span>
                    </span>
                    <span className="block text-[0.8125rem] tabular-nums text-ink-muted">
                      {formatDay(b.start, tz, { weekday: 'short', month: 'short' })}, {formatTime(b.start, tz)}
                    </span>
                    <span className="mt-1 flex items-center justify-between gap-2">
                      <span className="truncate text-[0.8125rem]">
                        {b.serviceName} with {b.staffName}
                      </span>
                      <StatusBadge status={b.status} />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Pager page={list.data.pagination.page} totalPages={list.data.pagination.totalPages} total={list.data.pagination.total} pageSize={PAGE_SIZE} onPage={(p) => update({ page: String(p) })} />
        </div>
      )}
      <BookingDrawer booking={open} timezone={tz} onClose={() => setOpen(null)} />
    </>
  );
}

function Pager({ page, totalPages, total, pageSize, onPage }: { page: number; totalPages: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
      <p className="text-sm tabular-nums text-ink-muted">
        {first} to {last} of {total}
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}
