import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import {
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
  addDays,
  addMonths,
  formatPlainDate,
  monthGrid,
  startOfMonth,
  weekday,
} from "../../lib/dates";
import { plural } from "../../lib/format";

interface DatePickerProps {
  month: string; // any date in the visible month
  onMonthChange: (month: string) => void;
  selected: string | null;
  onSelect: (date: string) => void;
  /** Slot counts per date; a date with 0 or no entry is unavailable. */
  counts: Map<string, number>;
  minDate: string;
  maxDate: string;
  loading?: boolean;
  label?: string;
}

/**
 * Month grid following the APG date picker pattern: one tabbable day, arrow keys move by
 * day and week, Home/End by week, Page Up/Down by month. Unavailable days stay focusable
 * (so arrow navigation never jumps) but cannot be chosen.
 */
export function DatePicker({
  month,
  onMonthChange,
  selected,
  onSelect,
  counts,
  minDate,
  maxDate,
  loading,
  label = "Choose a date",
}: DatePickerProps) {
  const weeks = monthGrid(month);
  const monthStart = startOfMonth(month);
  const [focusDate, setFocusDate] = useState<string>(
    () => selected ?? firstUsable(monthStart),
  );
  const grid = useRef<HTMLTableElement>(null);
  const wantFocus = useRef(false);

  function firstUsable(m: string) {
    const start = m < minDate ? minDate : m;
    return start.slice(0, 7) === m.slice(0, 7) ? start : m;
  }

  // The roving tab stop always sits inside the visible month.
  const inMonth = (d: string | null) =>
    d !== null && d.slice(0, 7) === monthStart.slice(0, 7);
  const tabStop = inMonth(focusDate)
    ? focusDate
    : inMonth(selected)
      ? selected!
      : firstUsable(monthStart);

  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    grid.current
      ?.querySelector<HTMLButtonElement>(`[data-date="${focusDate}"]`)
      ?.focus();
  }, [focusDate, monthStart]);

  const canPrev = addMonths(monthStart, -1) >= startOfMonth(minDate);
  const canNext = addMonths(monthStart, 1) <= maxDate;

  function move(to: string) {
    if (to < startOfMonth(minDate) || to > maxDate) return;
    wantFocus.current = true;
    setFocusDate(to);
    if (to.slice(0, 7) !== monthStart.slice(0, 7))
      onMonthChange(startOfMonth(to));
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, date: string) {
    const keys: Record<string, () => string> = {
      ArrowLeft: () => addDays(date, -1),
      ArrowRight: () => addDays(date, 1),
      ArrowUp: () => addDays(date, -7),
      ArrowDown: () => addDays(date, 7),
      Home: () => addDays(date, 1 - weekday(date)),
      End: () => addDays(date, 7 - weekday(date)),
      PageUp: () => clampDay(addMonths(date, -1), date),
      PageDown: () => clampDay(addMonths(date, 1), date),
    };
    const next = keys[e.key];
    if (!next) return;
    e.preventDefault();
    move(next());
  }

  const title = formatPlainDate(monthStart, { month: "long", year: "numeric" });

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-bold" id="month-title" aria-live="polite">
          {title}
        </h3>
        <div className="flex gap-1">
          <MonthButton
            label="Previous month"
            disabled={!canPrev}
            onClick={() => onMonthChange(addMonths(monthStart, -1))}
            dir="prev"
          />
          <MonthButton
            label="Next month"
            disabled={!canNext}
            onClick={() => onMonthChange(addMonths(monthStart, 1))}
            dir="next"
          />
        </div>
      </div>
      <table
        ref={grid}
        role="grid"
        aria-labelledby="month-title"
        aria-describedby="date-help"
        className="w-full table-fixed border-separate border-spacing-1"
      >
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr>
            {WEEKDAY_SHORT.map((d, i) => (
              <th
                key={d}
                scope="col"
                abbr={WEEKDAY_LONG[i]}
                className="pb-1 text-center text-xs font-semibold text-ink-subtle"
              >
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((date, i) =>
                date ? (
                  <td key={date} className="p-0">
                    <DayButton
                      date={date}
                      count={counts.get(date) ?? 0}
                      inRange={date >= minDate && date <= maxDate}
                      loading={!!loading}
                      selected={date === selected}
                      tabbable={date === tabStop}
                      onSelect={() => {
                        setFocusDate(date);
                        onSelect(date);
                      }}
                      onKeyDown={(e) => onKeyDown(e, date)}
                    />
                  </td>
                ) : (
                  <td key={`pad-${w}-${i}`} />
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p id="date-help" className="sr-only">
        Use the arrow keys to move between days and Enter to choose one.
      </p>
    </div>
  );
}

function clampDay(target: string, from: string) {
  const day = Number(from.slice(8, 10));
  const max = monthGrid(target).flat().filter(Boolean).length;
  return `${target.slice(0, 8)}${String(Math.min(day, max)).padStart(2, "0")}`;
}

function DayButton(props: {
  date: string;
  count: number;
  inRange: boolean;
  loading: boolean;
  selected: boolean;
  tabbable: boolean;
  onSelect: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const { date, count, inRange, loading, selected, tabbable } = props;
  const available = inRange && count > 0;
  const long = formatPlainDate(date, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const status = !inRange
    ? "not bookable"
    : loading
      ? "checking times"
      : available
        ? plural(count, "time") + " available"
        : "fully booked or closed";
  return (
    <button
      type="button"
      data-date={date}
      tabIndex={tabbable ? 0 : -1}
      aria-pressed={selected}
      aria-disabled={!available || undefined}
      aria-label={`${long}, ${status}`}
      data-loading={(inRange && loading) || undefined}
      onClick={() => available && props.onSelect()}
      onKeyDown={props.onKeyDown}
      className={`relative flex h-12 w-full flex-col items-center justify-center rounded-[var(--radius-control)] text-[0.9375rem] font-semibold tabular-nums transition-colors sm:h-13 ${
        selected
          ? "bg-juniper text-white"
          : available
            ? "bg-juniper-tint text-juniper hover:bg-juniper-soft"
            : inRange && loading
              ? // Still checking: neutral, never struck through as if closed.
                "cursor-progress bg-ink/[0.04] text-ink-subtle motion-safe:animate-pulse"
              : "cursor-default text-ink-subtle/70 line-through decoration-ink-subtle/40"
      }`}
    >
      {Number(date.slice(8, 10))}
      {available && !selected && (
        <span
          className="absolute bottom-1.5 size-1 rounded-full bg-juniper"
          aria-hidden="true"
        />
      )}
    </button>
  );
}

function MonthButton({
  label,
  disabled,
  onClick,
  dir,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  dir: "prev" | "next";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-10 place-items-center rounded-full border border-line-strong bg-surface text-ink hover:bg-canvas disabled:opacity-35"
    >
      <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
        <path
          d={
            dir === "prev"
              ? "M12.5 4.5L7 10l5.5 5.5"
              : "M7.5 4.5L13 10l-5.5 5.5"
          }
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
