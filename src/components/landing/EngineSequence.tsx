import type { ReactNode } from 'react';
import { ENGINE_DEMO, clockLabel, minutesOf } from '../../../shared/engine-demo';

const D = ENGINE_DEMO;
const DAY_START = minutesOf(D.hours.start);
const DAY_LEN = minutesOf(D.hours.end) - DAY_START;
const pos = (hhmm: string) => ((minutesOf(hhmm) - DAY_START) / DAY_LEN) * 100;
const span = (a: string, b: string) => ({ left: `${pos(a)}%`, width: `${pos(b) - pos(a)}%` });
const noticeEnd = (() => {
  const m = minutesOf(D.now) + D.minNoticeMinutes;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
})();

const STEPS = [
  { row: 'hours', title: 'Start with weekly hours', text: `Rosa works ${clockLabel(D.hours.start)} to ${clockLabel(D.hours.end)} on Thursdays.` },
  { row: 'off', title: 'Take away time off', text: `She is away from ${clockLabel(D.timeOff.start)} to ${clockLabel(D.timeOff.end)}.` },
  { row: 'booked', title: 'Take away bookings and their buffers', text: 'Each booking blocks its service time plus clean-up.' },
  { row: 'notice', title: 'Take away the notice window', text: `It is ${clockLabel(D.now)} and the studio needs 2 hours' notice, so nothing before ${clockLabel(noticeEnd)}.` },
  { row: 'open', title: 'Offer what is left', text: `Every ${D.slotIntervalMinutes} minutes where a ${D.service.durationMinutes}-minute ${D.service.name.toLowerCase()} fits.` },
];

/**
 * The slot engine's subtraction, drawn from the same numbers a unit test runs through the real
 * engine. Static: the final picture with every step listed. With motion: a short scroll scrub.
 */
export function EngineSequence() {
  const ticks = [9, 11, 13, 15, 17];
  return (
    <section aria-labelledby="engine-heading" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-24" data-engine>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
        <div>
          <h2 id="engine-heading" className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl" data-split>
            How the slot engine thinks
          </h2>
          <p className="mt-3 text-ink-muted">
            A pure function, tested on its own: weekly hours minus time off, existing bookings and the notice window. Daylight saving days are
            covered too.
          </p>
          <ol className="mt-6 flex flex-col gap-3.5">
            {STEPS.map((s, i) => (
              <li key={s.row} className="flex gap-3">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-juniper-tint text-xs font-bold tabular-nums text-juniper">
                  {i + 1}
                </span>
                <span>
                  <span className="block font-bold">{s.title}</span>
                  <span className="block text-sm text-ink-muted">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div
          className="surface self-start p-4 sm:p-6"
          role="img"
          aria-label={`Diagram: Rosa's Thursday from 9 AM to 5 PM. Time off, two bookings and the 2-hour notice window are removed, leaving ${D.slots.length} open times for a 30-minute men's cut, from ${clockLabel(D.slots[0])} to ${clockLabel(D.slots[D.slots.length - 1] ?? D.slots[0])}.`}
          data-engine-visual
        >
          <div aria-hidden="true">
            <div className="relative ml-[7.5rem] h-5 text-[0.6875rem] font-semibold tabular-nums text-ink-subtle sm:ml-[9rem]">
              {ticks.map((h, i) => (
                <span
                  key={h}
                  className={`absolute whitespace-nowrap ${i === 0 ? '' : i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`}
                  style={{ left: `${((h * 60 - DAY_START) / DAY_LEN) * 100}%` }}
                >
                  {h > 12 ? h - 12 : h} {h >= 12 ? 'PM' : 'AM'}
                </span>
              ))}
            </div>
            <div className="mt-1 flex flex-col gap-3">
              <Row label="Weekly hours">
                <div className="engine-block bg-juniper-soft" style={span(D.hours.start, D.hours.end)} data-engine-bar />
                <div className="engine-cut" style={span(D.timeOff.start, D.timeOff.end)} data-engine-cut="off" />
                {D.bookings.map((b) => (
                  <div key={b.start} className="engine-cut" style={span(b.start, b.end)} data-engine-cut="booked" />
                ))}
                <div className="engine-cut" style={span(D.hours.start, noticeEnd)} data-engine-cut="notice" />
              </Row>
              <Row label="Time off">
                <div className="engine-block hatch-off" style={span(D.timeOff.start, D.timeOff.end)} data-engine-block="off" />
              </Row>
              <Row label="Bookings">
                {D.bookings.map((b) => (
                  <div key={b.start} className="engine-block bg-[#1baf7a]/80" style={span(b.start, b.end)} data-engine-block="booked" />
                ))}
              </Row>
              <Row label="Notice">
                <div className="engine-block bg-amber/70" style={span(D.hours.start, noticeEnd)} data-engine-block="notice" />
              </Row>
              <Row label="Open" strong>
                {D.open.map((o) => (
                  <div key={o.start} className="engine-block bg-juniper" style={span(o.start, o.end)} data-engine-open />
                ))}
              </Row>
            </div>
            <div className="mt-5 border-t border-line pt-4">
              <p className="mb-2.5 text-xs font-semibold text-ink-muted">
                {D.slots.length} times offered for a {D.service.durationMinutes}-minute {D.service.name.toLowerCase()}
              </p>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                {D.slots.map((s) => (
                  <span
                    key={s}
                    className="grid h-9 place-items-center rounded-md border border-line-strong bg-surface text-[0.8125rem] font-semibold tabular-nums"
                    data-engine-slot
                  >
                    {clockLabel(s)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Row({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`w-[6.75rem] shrink-0 text-right text-xs sm:w-[8.25rem] ${strong ? 'font-bold text-ink' : 'font-semibold text-ink-muted'}`}>{label}</span>
      <div className="engine-track flex-1">{children}</div>
    </div>
  );
}
