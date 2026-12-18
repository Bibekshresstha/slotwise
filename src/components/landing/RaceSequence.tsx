import { RACE_DEMO, clockLabel, minutesOf } from '../../../shared/engine-demo';

const STEPS = [
  {
    title: 'Two customers pick the same time',
    text: 'Avery and Kenji both choose 2:30 PM with Rosa, a moment apart, on different devices.',
  },
  {
    title: "Both requests race for Rosa's time",
    text: 'Each booking tries to claim every 5-minute unit from 2:30 to 3:45: the 60-minute cut plus its 15-minute clean-up buffer.',
  },
  {
    title: 'The database lets exactly one win',
    text: "A unique index on staff and time unit means only one transaction can write those units. Avery's commits first, so all 15 lock.",
  },
  {
    title: 'The other gets a clear answer',
    text: "Kenji's request fails with 409 and is offered the next free time, 3:45 PM. No double booking, nothing to clean up by hand.",
  },
];

const UNITS = RACE_DEMO.serviceUnits + RACE_DEMO.bufferUnits;
const startMin = minutesOf(RACE_DEMO.start);
const label = (m: number) => clockLabel(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, false);

/**
 * The concurrency story told with real UI pieces. Without motion it reads as a numbered list
 * beside the final state; with motion the lazy layer pins it and scrubs through the steps.
 */
export function RaceSequence() {
  return (
    <section aria-labelledby="race-heading" className="race border-y border-line bg-surface" data-race data-step="4">
      <div className="race-pin mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:py-16">
        <div>
          <h2 id="race-heading" className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl" data-split>
            No double booking, even when two people tap at once.
          </h2>
          <ol className="race-steps mt-6 lg:mt-8">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative pl-5">
                <h3 className="font-bold">
                  <span className="mr-2 tabular-nums">{i + 1}.</span>
                  {s.title}
                </h3>
                <p className="mt-1 text-[0.9375rem] leading-relaxed">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>

        <div
          className="race-stage relative overflow-hidden rounded-[1.25rem] border border-line bg-canvas p-4 sm:p-6"
          role="img"
          aria-label="Diagram: Avery and Kenji both request 2:30 PM with Rosa. Avery's request locks the 15 five-minute units from 2:30 to 3:45. Kenji's request is refused with 409 and offered 3:45 PM."
          data-race-stage
        >
          <div aria-hidden="true">
            <p className="text-center text-[0.8125rem] font-semibold text-ink-muted">
              Thursday, {clockLabel(RACE_DEMO.start)}, {RACE_DEMO.service} with {RACE_DEMO.staff}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-6">
              <Customer name="Avery" device="phone" side="a" />
              <Customer name="Kenji" device="laptop" side="b" />
            </div>

            <div className="relative mt-8 sm:mt-10">
              <div className="race-packet absolute -top-7 left-[18%] z-10 items-center gap-1.5 rounded-full bg-juniper px-3 py-1 text-xs font-bold text-white shadow-lg" data-packet="a">
                Avery<span className="hidden sm:inline">: book {clockLabel(RACE_DEMO.start, false)}</span>
              </div>
              <div className="race-packet absolute -top-7 right-[14%] z-10 items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-xs font-bold text-white shadow-lg" data-packet="b">
                Kenji<span className="hidden sm:inline">: book {clockLabel(RACE_DEMO.start, false)}</span>
              </div>
              <p className="mb-2 text-xs font-semibold text-ink-muted">Rosa's time, in 5-minute units</p>
              <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${UNITS}, minmax(0, 1fr))` }}>
                {Array.from({ length: UNITS }, (_, i) => (
                  <div key={i} className="lock-cell h-8 sm:h-10" data-buffer={i >= RACE_DEMO.serviceUnits ? '' : undefined}>
                    <div className="lock-fill" data-lock-fill />
                  </div>
                ))}
              </div>
              <div className="mt-1.5 flex justify-between text-[0.6875rem] font-semibold tabular-nums text-ink-subtle">
                <span>{label(startMin)}</span>
                <span className="pl-[40%]">{label(startMin + 60)}</span>
                <span>{label(startMin + 75)}</span>
              </div>
              <p className="mt-1 text-right text-[0.6875rem] text-ink-subtle">Last 3 units: clean-up buffer</p>
            </div>

            <div className="mt-5 grid gap-2 sm:grid-cols-2 sm:gap-3">
              <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-juniper/30 bg-juniper-tint px-3 py-2.5 text-sm" data-result="a">
                <span className="rounded bg-juniper px-1.5 py-0.5 text-xs font-bold tabular-nums text-white">201</span>
                <span className="font-semibold">Avery is booked</span>
              </div>
              <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-danger/30 bg-danger-tint px-3 py-2.5 text-sm" data-result="b">
                <span className="rounded bg-danger px-1.5 py-0.5 text-xs font-bold tabular-nums text-white">409</span>
                <span className="font-semibold">Slot taken for Kenji</span>
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 py-2.5 text-sm" data-suggest>
              <span className="text-ink-muted">Offered to Kenji instead</span>
              <span className="rounded-md bg-juniper px-2.5 py-1 font-bold tabular-nums text-white">{clockLabel(RACE_DEMO.nextFree)}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Customer({ name, device, side }: { name: string; device: 'phone' | 'laptop'; side: 'a' | 'b' }) {
  return (
    <div className="relative rounded-[var(--radius-surface)] border border-line bg-surface p-3 shadow-[0_1px_0_var(--color-line)] sm:p-4" data-customer={side}>
      <div className="flex items-center gap-2">
        <span className="grid size-8 place-items-center rounded-full bg-canvas text-xs font-bold ring-1 ring-line">{name[0]}</span>
        <span className="min-w-0">
          <span className="block text-sm font-bold">{name}</span>
          <span className="block text-xs text-ink-subtle">on a {device}</span>
        </span>
      </div>
      <div className="mt-3 grid h-9 place-items-center rounded-md border border-juniper bg-juniper text-sm font-bold tabular-nums text-white" data-pick={side}>
        {clockLabel(RACE_DEMO.start)}
      </div>
      <svg viewBox="0 0 24 24" className="absolute bottom-1 right-3 size-6 drop-shadow" data-cursor={side}>
        <path d="M5 3l14 8-6.2 1.6L9.6 19z" fill="#111827" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
