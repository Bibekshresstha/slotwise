/**
 * The worked example drawn on the landing page ("How the slot engine thinks"). It is plain
 * data so the browser can draw it without the engine, and tests/unit/engine-demo.test.ts runs
 * the real slot engine on the same inputs to prove the picture is not made up.
 */
export const ENGINE_DEMO = {
  date: '2026-03-12', // a Thursday
  weekday: 4,
  timezone: 'America/Los_Angeles',
  staff: 'Rosa',
  hours: { start: '09:00', end: '17:00' },
  timeOff: { start: '12:00', end: '13:00' },
  bookings: [
    { start: '10:00', end: '11:15', label: "Women's cut + buffer" },
    { start: '14:30', end: '15:45', label: "Avery's 2:30 booking + buffer" },
  ],
  now: '09:10',
  minNoticeMinutes: 120,
  slotIntervalMinutes: 15,
  service: { name: "Men's cut", durationMinutes: 30 },
  /** What the engine returns for the inputs above (local times). */
  slots: ['11:15', '11:30', '13:00', '13:15', '13:30', '13:45', '14:00', '15:45', '16:00', '16:15', '16:30'],
  /** Open stretches left after the subtractions. */
  open: [
    { start: '11:10', end: '12:00' },
    { start: '13:00', end: '14:30' },
    { start: '15:45', end: '17:00' },
  ],
} as const;

/** The race in "No double booking": Women's cut with Rosa, 60 minutes plus a 15-minute buffer. */
export const RACE_DEMO = {
  staff: 'Rosa',
  service: "Women's cut",
  start: '14:30',
  serviceUnits: 12, // 60 minutes in 5-minute units
  bufferUnits: 3, // 15-minute buffer
  nextFree: '15:45',
} as const;

export function minutesOf(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function clockLabel(hhmm: string, withSuffix = true): string {
  const m = minutesOf(hhmm);
  const h = Math.floor(m / 60);
  const hour = h % 12 === 0 ? 12 : h % 12;
  const time = `${hour}:${String(m % 60).padStart(2, '0')}`;
  return withSuffix ? `${time} ${h >= 12 ? 'PM' : 'AM'}` : time;
}
