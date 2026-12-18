const SLOTS = ['11:15', '1:00', '1:45', '2:30', '3:45', '4:30'];
const DAY = [
  { time: '9:00 AM', service: "Men's cut", who: 'Theo', color: '#eb6834' },
  { time: '10:00 AM', service: "Women's cut", who: 'Rosa', color: '#1baf7a' },
  { time: '2:30 PM', service: "Women's cut", who: 'Rosa', color: '#1baf7a', fresh: true },
  { time: '4:00 PM', service: 'Blowout', who: 'Maya', color: '#2a78d6' },
];
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * The hero product shot: four planes in CSS 3D space (week grid, the owner's day, the
 * customer's booking card, the confirmation). It is a picture of the product, so screen
 * readers get one description instead of the decorative text inside.
 */
export function HeroScene() {
  return (
    <div
      className="hero-stage"
      role="img"
      aria-label="Product preview: a customer picks 2:30 PM with Rosa on the booking page, the booking is confirmed, and it appears in the owner's day view."
      data-hero-stage
    >
      <div className="hero-tilt" aria-hidden="true" data-hero-tilt>
        <div className="hero-rig" data-hero-rig>
          <div className="hero-slot slot-desk">
            <div className="hero-plane hero-desk">
              <div className="grid grid-cols-7 px-[2%] pt-[2.4%] text-[0.8em] font-semibold text-white/80">
                {WEEK.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
            </div>
          </div>

          <div className="hero-slot slot-day">
            <div className="hero-plane p-[1.1em]">
              <div className="flex items-baseline justify-between">
                <p className="text-[1.25em] font-extrabold tracking-tight">Today</p>
                <p className="text-[0.85em] font-semibold tabular-nums text-ink-subtle">4 bookings, $310</p>
              </div>
              <ol className="mt-[0.8em] flex flex-col gap-[0.45em]">
                {DAY.map((row, i) => (
                  <li key={row.time}>
                    {i === 2 && (
                      <div className="my-[0.45em] flex items-center gap-[0.6em]">
                        <span className="text-[0.8em] font-bold tabular-nums text-[#7a4a05]">1:12 PM</span>
                        <span className="h-[2px] flex-1 rounded bg-amber" />
                      </div>
                    )}
                    <div
                      className={`flex items-center gap-[0.8em] rounded-md border-l-4 bg-canvas px-[0.8em] py-[0.55em] ${row.fresh ? 'hero-new bg-amber-tint' : ''}`}
                      style={{ borderLeftColor: row.color }}
                    >
                      <span className="w-[5.2em] shrink-0 font-bold tabular-nums">{row.time}</span>
                      <span className="min-w-0 flex-1 truncate font-semibold">{row.service}</span>
                      <span className="text-[0.9em] text-ink-muted">{row.who}</span>
                      {row.fresh && <span className="rounded-full bg-amber px-[0.5em] py-[0.1em] text-[0.75em] font-bold text-ink">New</span>}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className="hero-slot slot-book">
            <div className="hero-plane p-[1.1em]">
              <p className="text-[0.85em] font-semibold text-ink-subtle">/b/juniper-demo</p>
              <p className="mt-[0.5em] text-[1.1em] font-extrabold leading-tight">Juniper Hair Studio</p>
              <p className="text-[0.9em] text-ink-muted">Women's cut with Rosa</p>
              <p className="mt-[0.9em] text-[0.9em] font-bold">Thursday, March 12</p>
              <div className="mt-[0.5em] grid grid-cols-3 gap-[0.4em]">
                {SLOTS.map((s) => (
                  <span
                    key={s}
                    className={`grid h-[2.6em] place-items-center rounded-md border text-[0.95em] font-semibold tabular-nums ${
                      s === '2:30' ? 'hero-pick border-juniper' : 'border-line-strong'
                    }`}
                  >
                    {s}
                  </span>
                ))}
              </div>
              <span className="mt-[0.9em] grid h-[2.7em] place-items-center rounded-md bg-ink text-[0.9em] font-bold text-white">Confirm booking</span>
            </div>
          </div>

          <div className="hero-slot slot-toast">
            <div className="hero-plane flex items-center gap-[0.8em] bg-ink px-[1em] py-[0.85em] text-white">
              <span className="grid size-[2.2em] shrink-0 place-items-center rounded-full bg-juniper">
                <svg viewBox="0 0 16 16" className="size-[1.1em]">
                  <path d="M3 8.5l3 3 7-7" fill="none" stroke="#f2a93b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <span className="min-w-0">
                <span className="block truncate font-bold">Booked: Women's cut</span>
                <span className="block truncate text-[0.9em] tabular-nums text-white/75">With Rosa, Thursday 2:30 PM</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
