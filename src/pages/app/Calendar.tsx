import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { BookingDto, CalendarResponse, StaffDto } from '../../../shared/types';
import { BookingDrawer } from '../../components/dashboard/BookingDrawer';
import { Button } from '../../components/ui/Button';
import { ErrorBlock, LoadingBlock } from '../../components/ui/misc';
import { api } from '../../lib/api';
import { WEEKDAY_SHORT, addDays, formatPlainDate, startOfWeek, weekday } from '../../lib/dates';
import { formatTime, todayInZone, zoneName, zonedParts } from '../../lib/format';
import { keys, useBusiness } from '../../lib/queries';

const PX_PER_MIN = 1.1;

export default function Calendar() {
  const business = useBusiness();
  const tz = business.timezone;
  const today = todayInZone(tz);
  const [params, setParams] = useSearchParams();
  const weekStart = startOfWeek(params.get('week') ?? today);
  const [pickedDay, setDay] = useState<string | null>(null);
  const inWeek = (d: string) => weekStart <= d && d <= addDays(weekStart, 6);
  const day = pickedDay && inWeek(pickedDay) ? pickedDay : inWeek(today) ? today : weekStart;
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<BookingDto | null>(null);

  const query = useQuery({
    queryKey: keys.calendar(weekStart, 7),
    queryFn: () => api<CalendarResponse>('/dashboard/calendar', { query: { start: weekStart, days: 7 } }),
    placeholderData: keepPreviousData,
  });

  // Slide the week in from the side the owner moved towards, once its data has arrived.
  const shownWeek = query.data?.start;
  const [lastWeek, setLastWeek] = useState(shownWeek);
  const [weekDir, setWeekDir] = useState<'forward' | 'back' | null>(null);
  if (shownWeek && shownWeek !== lastWeek) {
    setLastWeek(shownWeek);
    setWeekDir(lastWeek ? (shownWeek > lastWeek ? 'forward' : 'back') : null);
  }

  const setWeek = (w: string) => setParams((p) => {
    const next = new URLSearchParams(p);
    next.set('week', w);
    return next;
  });

  const range = `${formatPlainDate(weekStart, { month: 'short', day: 'numeric' })} to ${formatPlainDate(addDays(weekStart, 6), { month: 'short', day: 'numeric', year: 'numeric' })}`;

  return (
    <>
      <title>{`Calendar | ${business.name}`}</title>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Calendar</h1>
          <p className="mt-1 text-ink-muted" aria-live="polite">
            Week of {range}, {zoneName(tz)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setWeek(addDays(weekStart, -7))} aria-label="Previous week">
            <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true"><path d="M12.5 4.5L7 10l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setWeek(startOfWeek(today))} disabled={weekStart === startOfWeek(today)}>
            This week
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setWeek(addDays(weekStart, 7))} aria-label="Next week">
            <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true"><path d="M7.5 4.5L13 10l-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </Button>
        </div>
      </div>

      {query.isPending ? (
        <LoadingBlock label="Loading calendar" />
      ) : query.error ? (
        <ErrorBlock message={query.error.message} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <StaffFilter staff={query.data.staff} hidden={hidden} onToggle={(id) => setHidden((h) => {
            const next = new Set(h);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          })} />
          <div className="mb-3 flex gap-1 overflow-x-auto pb-1 md:hidden" role="group" aria-label="Choose a day">
            {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={d === day}
                onClick={() => setDay(d)}
                className={`flex min-w-12 flex-1 flex-col items-center rounded-[var(--radius-control)] border px-2 py-1.5 text-xs font-semibold ${
                  d === day ? 'border-juniper bg-juniper text-white' : 'border-line bg-surface text-ink-muted'
                }`}
              >
                {WEEKDAY_SHORT[weekday(d) - 1]}
                <span className="text-base font-extrabold tabular-nums">{Number(d.slice(8))}</span>
              </button>
            ))}
          </div>
          <div key={shownWeek} className={weekDir === 'forward' ? 'step-forward' : weekDir === 'back' ? 'step-back' : undefined}>
            <WeekGrid data={query.data} weekStart={query.data.start} today={today} mobileDay={day} hidden={hidden} onOpen={setOpen} />
          </div>
        </>
      )}
      <BookingDrawer booking={open} timezone={tz} onClose={() => setOpen(null)} />
    </>
  );
}

function StaffFilter({ staff, hidden, onToggle }: { staff: StaffDto[]; hidden: Set<string>; onToggle: (id: string) => void }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Show staff">
      {staff.map((s) => {
        const on = !hidden.has(s.id);
        return (
          <button
            key={s.id}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(s.id)}
            className={`inline-flex h-9 items-center gap-2 rounded-full border px-3 text-sm font-semibold transition-colors ${
              on ? 'border-line-strong bg-surface text-ink' : 'border-dashed border-line-strong bg-transparent text-ink-subtle line-through'
            }`}
          >
            <span className="size-2.5 rounded-full" style={{ backgroundColor: on ? s.color : 'transparent', boxShadow: `inset 0 0 0 2px ${s.color}` }} aria-hidden="true" />
            {s.name}
          </button>
        );
      })}
    </div>
  );
}

interface Placed {
  booking: BookingDto;
  top: number;
  height: number;
  lane: number;
  lanes: number;
}

function layoutDay(bookings: BookingDto[], tz: string, startMin: number): Placed[] {
  const items = bookings
    .map((b) => {
      const s = zonedParts(b.start, tz).minutes;
      const mins = Math.max(15, (new Date(b.end).getTime() - new Date(b.start).getTime()) / 60_000);
      return { booking: b, s, e: s + mins };
    })
    .sort((a, b) => a.s - b.s || a.e - b.e);
  const placed: Placed[] = [];
  let cluster: (typeof items[number] & { lane: number })[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.lane + 1));
    for (const c of cluster) {
      placed.push({ booking: c.booking, top: (c.s - startMin) * PX_PER_MIN, height: (c.e - c.s) * PX_PER_MIN, lane: c.lane, lanes });
    }
    cluster = [];
  };
  for (const item of items) {
    if (item.s >= clusterEnd && cluster.length) flush();
    const laneEnds: number[] = [];
    for (const c of cluster) laneEnds[c.lane] = Math.max(laneEnds[c.lane] ?? -1, c.e);
    let lane = laneEnds.findIndex((end) => end <= item.s);
    if (lane === -1) lane = laneEnds.length;
    cluster.push({ ...item, lane });
    clusterEnd = Math.max(clusterEnd, item.e);
  }
  if (cluster.length) flush();
  return placed;
}

function WeekGrid(props: {
  data: CalendarResponse;
  weekStart: string;
  today: string;
  mobileDay: string;
  hidden: Set<string>;
  onOpen: (b: BookingDto) => void;
}) {
  const { data, weekStart, today, mobileDay, hidden, onOpen } = props;
  const tz = data.timezone;
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const visible = data.bookings.filter((b) => !hidden.has(b.staffId));

  const [startMin, endMin] = useMemo(() => {
    let lo = 9 * 60;
    let hi = 17 * 60;
    for (const s of data.staff) {
      for (const h of s.weeklyHours) {
        const [sh = 0, sm = 0] = h.start.split(':').map(Number);
        const [eh = 0, em = 0] = h.end.split(':').map(Number);
        lo = Math.min(lo, sh * 60 + sm);
        hi = Math.max(hi, eh * 60 + em);
      }
    }
    for (const b of data.bookings) {
      const s = zonedParts(b.start, tz).minutes;
      lo = Math.min(lo, s);
      hi = Math.max(hi, s + b.durationMinutes);
    }
    return [Math.floor(lo / 60) * 60, Math.min(24 * 60, Math.ceil(hi / 60) * 60)];
  }, [data, tz]);
  const hours = Array.from({ length: (endMin - startMin) / 60 }, (_, i) => startMin + i * 60);
  const height = (endMin - startMin) * PX_PER_MIN;
  const nowParts = zonedParts(new Date(), tz);

  const timeOffFor = (date: string) =>
    data.staff.filter((s) => !hidden.has(s.id) && s.timeOff.some((t) => t.startDate <= date && date <= t.endDate));

  return (
    <div className="surface overflow-hidden">
      <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] md:grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]">
        <div className="border-b border-line" />
        {days.map((d) => (
          <div key={d} className={`border-b border-l border-line px-2 py-2 ${d === mobileDay ? '' : 'hidden md:block'}`}>
            <p className={`text-xs font-semibold ${d === today ? 'text-juniper' : 'text-ink-muted'}`}>
              {WEEKDAY_SHORT[weekday(d) - 1]}
              {d === today && ', today'}
            </p>
            <p className={`text-lg font-extrabold tabular-nums ${d === today ? 'text-juniper' : ''}`}>{Number(d.slice(8))}</p>
            <div className="mt-1 flex min-h-5 flex-wrap gap-1">
              {timeOffFor(d).map((s) => (
                <span key={s.id} className="rounded bg-[repeating-linear-gradient(135deg,#eef0ee_0_4px,#fff_4px_8px)] px-1.5 py-0.5 text-[0.6875rem] font-semibold text-ink-muted ring-1 ring-line">
                  {s.name.split(' ')[0]} off
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="max-h-[70dvh] overflow-y-auto">
        <div className="relative grid grid-cols-[3.5rem_minmax(0,1fr)] md:grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]" style={{ height }}>
          <div className="relative">
            {hours.map((h) => (
              <span
                key={h}
                className={`absolute right-2 text-[0.6875rem] font-semibold tabular-nums text-ink-subtle ${h === startMin ? 'translate-y-0.5' : '-translate-y-1/2'}`}
                style={{ top: (h - startMin) * PX_PER_MIN }}
              >
                {formatTime(new Date(Date.UTC(2026, 0, 1, h / 60)), 'UTC').replace(':00', '')}
              </span>
            ))}
          </div>
          {days.map((d) => {
            const dayBookings = visible.filter((b) => zonedParts(b.start, tz).date === d);
            const placed = layoutDay(dayBookings, tz, startMin);
            return (
              <section
                key={d}
                aria-label={`${formatPlainDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}, ${dayBookings.length} bookings`}
                className={`relative border-l border-line ${d === mobileDay ? '' : 'hidden md:block'} ${d === today ? 'bg-juniper-tint/25' : ''}`}
              >
                {hours.map((h) => (
                  <div key={h} className="absolute inset-x-0 border-t border-line/70" style={{ top: (h - startMin) * PX_PER_MIN }} aria-hidden="true" />
                ))}
                {d === today && nowParts.minutes >= startMin && nowParts.minutes <= endMin && (
                  <div className="absolute inset-x-0 z-10 h-0.5 bg-amber" style={{ top: (nowParts.minutes - startMin) * PX_PER_MIN }} aria-hidden="true">
                    <span className="now-pulse absolute -left-1 -top-1 size-2.5 rounded-full bg-amber" />
                  </div>
                )}
                <ul>
                  {placed.map((p) => (
                    <li key={p.booking.id}>
                      <CalendarBlock placed={p} tz={tz} onOpen={onOpen} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CalendarBlock({ placed, tz, onOpen }: { placed: Placed; tz: string; onOpen: (b: BookingDto) => void }) {
  const { booking: b, top, height, lane, lanes } = placed;
  const compact = height < 44;
  const muted = b.status === 'completed';
  const noShow = b.status === 'no_show';
  return (
    <button
      type="button"
      onClick={() => onOpen(b)}
      className={`absolute flex flex-col items-stretch justify-start overflow-hidden rounded-md border-l-[3px] py-1 text-left leading-tight ${lanes > 1 ? 'px-1 text-[0.6875rem]' : 'px-1.5 text-[0.75rem]'} text-ink shadow-[0_1px_2px_rgb(17_24_39/0.06)] hover:z-20 hover:shadow-md focus-visible:z-20 ${muted ? 'opacity-70' : ''} ${noShow ? 'outline-1 outline-dashed outline-[#b77708]' : ''}`}
      style={{
        top: top + 1,
        height: Math.max(20, height - 2),
        left: `calc(${(lane / lanes) * 100}% + 2px)`,
        width: `calc(${100 / lanes}% - 4px)`,
        backgroundColor: `color-mix(in srgb, ${b.staffColor} 14%, white)`,
        borderLeftColor: b.staffColor,
      }}
      aria-label={`${formatTime(b.start, tz)} to ${formatTime(b.end, tz)}, ${b.serviceName} for ${b.customer.name} with ${b.staffName}${b.status !== 'confirmed' ? `, ${b.status.replace('_', '-')}` : ''}`}
    >
      <span className="block truncate font-bold tabular-nums">
        {formatTime(b.start, tz)} {compact && <span className="font-semibold">{b.customer.name.split(' ')[0]}</span>}
      </span>
      {!compact && (
        <>
          <span className="block truncate font-semibold">{b.customer.name}</span>
          <span className="block truncate text-ink-muted">
            {b.serviceName}, {b.staffName.split(' ')[0]}
          </span>
        </>
      )}
    </button>
  );
}
