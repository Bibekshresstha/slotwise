/**
 * Slot engine: a pure function from (rules, schedules, existing bookings, now) to bookable
 * start times. It does no I/O, so every rule is unit-tested with fixed inputs.
 *
 * Time model
 * - Weekly hours are wall-clock times in the business time zone ("09:00"–"17:00").
 * - Each local day's opening hours are converted to real instants with Luxon, so a 23-hour
 *   (spring forward) or 25-hour (fall back) day yields the right number of real minutes.
 * - Candidates step forward in absolute minutes from the opening instant, which means a
 *   non-existent local time (02:30 on spring-forward day) is never offered.
 * - All intervals are half-open [start, end).
 */
import { DateTime } from 'luxon';

export interface Interval {
  start: Date;
  end: Date;
}

export interface WeeklyHoursInterval {
  day: number; // ISO weekday 1 (Mon) .. 7 (Sun)
  start: string; // "HH:MM"
  end: string; // "HH:MM" or "24:00"
}

export interface StaffSchedule {
  id: string;
  weeklyHours: WeeklyHoursInterval[];
  timeOff: Interval[];
  /** Existing bookings for this staff member: [start, end + buffer). */
  busy: Interval[];
}

export interface AvailabilityRules {
  timezone: string;
  slotIntervalMinutes: number;
  minNoticeMinutes: number;
  /** Number of calendar days, starting today (business time), that can be booked. */
  bookingWindowDays: number;
}

export interface AvailabilityQuery extends AvailabilityRules {
  /** Inclusive local date range "YYYY-MM-DD". */
  from: string;
  to: string;
  now: Date;
  durationMinutes: number;
  bufferAfterMinutes: number;
  staff: StaffSchedule[];
}

export interface Slot {
  /** UTC ISO instant. */
  start: string;
  /** Staff members free for the whole service + buffer at this start, in input order. */
  staffIds: string[];
}

export interface DayAvailability {
  date: string;
  slots: Slot[];
}

const MINUTE = 60_000;

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();
}

/**
 * The real instant for a wall-clock time on a local date in a zone.
 * - Ambiguous times (the repeated hour when clocks fall back) resolve to the first occurrence
 *   for an opening time and the last occurrence for a closing time, so the posted hours are
 *   honoured in full.
 * - Non-existent times (the skipped hour when clocks spring forward) move forward by the gap.
 */
export function localInstant(date: string, hhmm: string, zone: string, prefer: 'earlier' | 'later' = 'earlier'): number {
  if (hhmm === '24:00') return DateTime.fromISO(date, { zone }).plus({ days: 1 }).startOf('day').toMillis();
  const wall = `${date}T${hhmm}`;
  const naive = DateTime.fromISO(wall, { zone: 'utc' }).toMillis();
  const offsets = new Set(
    [-6, 0, 6].map((h) => DateTime.fromMillis(naive + h * 3_600_000, { zone }).offset),
  );
  const matches: number[] = [];
  for (const offset of offsets) {
    const instant = naive - offset * MINUTE;
    if (DateTime.fromMillis(instant, { zone }).toFormat("yyyy-MM-dd'T'HH:mm") === wall) matches.push(instant);
  }
  if (matches.length === 0) return DateTime.fromISO(wall, { zone }).toMillis();
  return prefer === 'earlier' ? Math.min(...matches) : Math.max(...matches);
}

export function todayIn(zone: string, now: Date): string {
  return DateTime.fromJSDate(now, { zone }).toISODate()!;
}

export function localDateOf(instant: Date, zone: string): string {
  return DateTime.fromJSDate(instant, { zone }).toISODate()!;
}

export function addDays(date: string, days: number): string {
  return DateTime.fromISO(date, { zone: 'utc' }).plus({ days }).toISODate()!;
}

/** First and last bookable local dates for the rules at `now`. */
export function bookableDateRange(rules: Pick<AvailabilityRules, 'timezone' | 'bookingWindowDays'>, now: Date) {
  const first = todayIn(rules.timezone, now);
  return { first, last: addDays(first, Math.max(0, rules.bookingWindowDays - 1)) };
}

/** Real-time bounds of a local calendar day: [00:00, next 00:00). */
export function localDayBounds(date: string, zone: string): Interval {
  const start = DateTime.fromISO(date, { zone }).startOf('day');
  return { start: start.toJSDate(), end: start.plus({ days: 1 }).startOf('day').toJSDate() };
}

export function computeAvailability(q: AvailabilityQuery): DayAvailability[] {
  const zone = q.timezone;
  const { first, last } = bookableDateRange(q, q.now);
  const earliestStart = q.now.getTime() + q.minNoticeMinutes * MINUTE;
  const serviceMs = q.durationMinutes * MINUTE;
  const occupiedMs = (q.durationMinutes + q.bufferAfterMinutes) * MINUTE;
  const stepMs = Math.max(5, q.slotIntervalMinutes) * MINUTE;

  const staff = q.staff.map((s) => ({
    ...s,
    blocked: [...s.busy, ...s.timeOff].sort((a, b) => a.start.getTime() - b.start.getTime()),
  }));

  const days: DayAvailability[] = [];
  for (let date = q.from; date <= q.to; date = addDays(date, 1)) {
    if (date < first || date > last) {
      days.push({ date, slots: [] });
      continue;
    }
    const weekday = DateTime.fromISO(date, { zone }).weekday;
    const byStart = new Map<number, string[]>();

    for (const member of staff) {
      for (const hours of member.weeklyHours) {
        if (hours.day !== weekday) continue;
        const open = localInstant(date, hours.start, zone, 'earlier');
        const close = localInstant(date, hours.end, zone, 'later');
        if (!(close > open)) continue;

        // Only blocks that can touch this window matter.
        const windowBlocks = member.blocked.filter(
          (b) => b.start.getTime() < close + occupiedMs && b.end.getTime() > open,
        );

        for (let t = open; t + serviceMs <= close; t += stepMs) {
          if (t < earliestStart) continue;
          const end = t + occupiedMs;
          const clash = windowBlocks.some((b) => b.start.getTime() < end && t < b.end.getTime());
          if (clash) continue;
          const list = byStart.get(t);
          if (list) {
            if (!list.includes(member.id)) list.push(member.id);
          } else {
            byStart.set(t, [member.id]);
          }
        }
      }
    }

    const order = new Map(q.staff.map((s, i) => [s.id, i]));
    const slots = [...byStart.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([t, ids]) => ({
        start: new Date(t).toISOString(),
        staffIds: ids.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)),
      }));
    days.push({ date, slots });
  }
  return days;
}

/** Staff free at exactly `start`, or [] if the time is not a bookable slot. */
export function staffFreeAt(q: Omit<AvailabilityQuery, 'from' | 'to'>, start: Date): string[] {
  const date = localDateOf(start, q.timezone);
  const [day] = computeAvailability({ ...q, from: date, to: date });
  const iso = start.toISOString();
  return day?.slots.find((s) => s.start === iso)?.staffIds ?? [];
}

/**
 * "Any available" resolution: prefer the staff member with the fewest bookings that day
 * (spreads work evenly), then the owner's staff order. Returns candidates best first, so the
 * caller can fall through to the next one if a concurrent booking wins the first.
 */
export function rankStaffForAny(
  candidateIds: string[],
  bookingsThatDay: Record<string, number>,
  staffOrder: string[],
): string[] {
  const position = new Map(staffOrder.map((id, i) => [id, i]));
  return [...candidateIds].sort(
    (a, b) =>
      (bookingsThatDay[a] ?? 0) - (bookingsThatDay[b] ?? 0) ||
      (position.get(a) ?? Number.MAX_SAFE_INTEGER) - (position.get(b) ?? Number.MAX_SAFE_INTEGER),
  );
}
