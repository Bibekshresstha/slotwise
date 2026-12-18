import { type CSSProperties, useState, useSyncExternalStore } from 'react';
import { formatTime, zonedParts } from '../../lib/format';
import { prefersReducedMotion } from '../../lib/motion';

interface SlotGridProps {
  slots: { start: string }[];
  timezone: string;
  selected: string | null;
  onSelect: (start: string) => void;
  dateLabel: string;
}

const PERIODS = [
  { name: 'Morning', from: 0, to: 12 * 60 },
  { name: 'Afternoon', from: 12 * 60, to: 17 * 60 },
  { name: 'Evening', from: 17 * 60, to: 24 * 60 },
];

/** How many columns the grid has right now (3 on phones, 4 from 640px), for the row stagger. */
const wide = typeof window !== 'undefined' ? window.matchMedia('(min-width: 640px)') : null;
function useColumns(): number {
  return useSyncExternalStore(
    (onChange) => {
      wide?.addEventListener('change', onChange);
      return () => wide?.removeEventListener('change', onChange);
    },
    () => (wide?.matches ? 4 : 3),
    () => 3,
  );
}

/** Pause long enough for the fill to read as feedback, then move on (instant under reduced motion). */
const FILL_MS = 170;

/**
 * Times grouped by part of day. Each time is a button: Tab moves between them, Enter picks one.
 * Rows arrive in a short stagger and the chosen time fills like a block being claimed.
 */
export function SlotGrid({ slots, timezone, selected, onSelect, dateLabel }: SlotGridProps) {
  const columns = useColumns();
  const [filling, setFilling] = useState<string | null>(null);
  const groups = PERIODS.map((p) => ({
    ...p,
    slots: slots.filter((s) => {
      const m = zonedParts(s.start, timezone).minutes;
      return m >= p.from && m < p.to;
    }),
  })).filter((g) => g.slots.length > 0);

  function choose(start: string) {
    if (filling) return;
    if (prefersReducedMotion()) {
      onSelect(start);
      return;
    }
    setFilling(start);
    window.setTimeout(() => onSelect(start), FILL_MS);
  }

  return (
    <div className="flex flex-col gap-5">
      {groups.map((g, groupIndex) => (
        <section key={g.name} aria-label={`${g.name} times on ${dateLabel}`}>
          <h4 className="mb-2 text-sm font-semibold text-ink-muted">{g.name}</h4>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {g.slots.map((s, i) => {
              const label = formatTime(s.start, timezone);
              const isSelected = s.start === selected;
              const isFilling = s.start === filling;
              return (
                <li key={s.start} className="slot-in" style={{ '--row': Math.floor(i / columns), '--group': groupIndex } as CSSProperties}>
                  <button
                    type="button"
                    aria-pressed={isSelected || isFilling}
                    onClick={() => choose(s.start)}
                    className={`slot-fill h-12 w-full rounded-[var(--radius-control)] border text-[0.9375rem] font-semibold tabular-nums transition-colors ${
                      isFilling ? 'is-filling' : ''
                    } ${
                      isSelected
                        ? 'border-juniper bg-juniper text-white'
                        : 'border-line-strong bg-surface text-ink hover:border-juniper hover:bg-juniper-tint hover:text-juniper'
                    }`}
                  >
                    {label}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
