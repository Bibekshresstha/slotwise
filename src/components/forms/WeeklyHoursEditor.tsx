import type { WeeklyInterval } from '../../../shared/types';
import { WEEKDAY_LONG } from '../../lib/dates';

const TIMES: string[] = [];
for (let m = 5 * 60; m <= 23 * 60; m += 15) TIMES.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);

export function timeLabel(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const suffix = h >= 12 && h < 24 ? 'PM' : 'AM';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function summarizeHours(hours: WeeklyInterval[]): string {
  const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => hours.some((h) => h.day === d));
  if (days.length === 0) return 'No working hours';
  const short = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return days.map((d) => short[d - 1]).join(', ');
}

interface Props {
  value: WeeklyInterval[];
  onChange: (value: WeeklyInterval[]) => void;
  error?: string;
  idPrefix: string;
}

/** One opening interval per weekday: a checkbox to open the day and two time selects. */
export function WeeklyHoursEditor({ value, onChange, error, idPrefix }: Props) {
  const byDay = (day: number) => value.find((v) => v.day === day);
  function set(day: number, next: WeeklyInterval | null) {
    const rest = value.filter((v) => v.day !== day);
    onChange(next ? [...rest, next].sort((a, b) => a.day - b.day) : rest);
  }
  return (
    <fieldset aria-describedby={error ? `${idPrefix}-error` : undefined}>
      <legend className="mb-2 text-sm font-semibold">Weekly hours</legend>
      <div className="divide-y divide-line rounded-[var(--radius-control)] border border-line">
        {WEEKDAY_LONG.map((name, i) => {
          const day = i + 1;
          const current = byDay(day);
          const open = Boolean(current);
          return (
            <div key={day} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
              <label className="flex w-36 items-center gap-2.5 text-[0.9375rem] font-semibold">
                <input
                  type="checkbox"
                  className="size-4.5 accent-juniper"
                  checked={open}
                  onChange={(e) => set(day, e.target.checked ? { day, start: '09:00', end: '17:00' } : null)}
                />
                {name}
              </label>
              {current ? (
                <div className="flex items-center gap-2">
                  <label className="sr-only" htmlFor={`${idPrefix}-${day}-start`}>
                    {name} opens
                  </label>
                  <select
                    id={`${idPrefix}-${day}-start`}
                    value={current.start}
                    onChange={(e) => set(day, { ...current, start: e.target.value })}
                    className="h-10 rounded-[var(--radius-control)] border border-line-strong bg-surface px-2 text-sm tabular-nums"
                  >
                    {TIMES.map((t) => (
                      <option key={t} value={t}>
                        {timeLabel(t)}
                      </option>
                    ))}
                  </select>
                  <span className="text-sm text-ink-muted">to</span>
                  <label className="sr-only" htmlFor={`${idPrefix}-${day}-end`}>
                    {name} closes
                  </label>
                  <select
                    id={`${idPrefix}-${day}-end`}
                    value={current.end}
                    onChange={(e) => set(day, { ...current, end: e.target.value })}
                    className="h-10 rounded-[var(--radius-control)] border border-line-strong bg-surface px-2 text-sm tabular-nums"
                  >
                    {TIMES.map((t) => (
                      <option key={t} value={t}>
                        {timeLabel(t)}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <span className="text-sm text-ink-subtle">Closed</span>
              )}
            </div>
          );
        })}
      </div>
      {error && (
        <p id={`${idPrefix}-error`} className="mt-1.5 text-[0.8125rem] font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
