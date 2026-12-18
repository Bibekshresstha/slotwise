import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { computeAvailability } from '../../server/engine/slots.js';
import { ENGINE_DEMO, RACE_DEMO } from '../../shared/engine-demo.js';
import { lockUnits } from '../../server/engine/units.js';

const d = ENGINE_DEMO;
const at = (hhmm: string) => DateTime.fromISO(`${d.date}T${hhmm}`, { zone: d.timezone }).toJSDate();

describe('landing page worked examples match the real engine', () => {
  it('"How the slot engine thinks" shows exactly the slots the engine returns', () => {
    const [day] = computeAvailability({
      timezone: d.timezone,
      slotIntervalMinutes: d.slotIntervalMinutes,
      minNoticeMinutes: d.minNoticeMinutes,
      bookingWindowDays: 30,
      from: d.date,
      to: d.date,
      now: at(d.now),
      durationMinutes: d.service.durationMinutes,
      bufferAfterMinutes: 0,
      staff: [
        {
          id: 'rosa',
          weeklyHours: [{ day: d.weekday, start: d.hours.start, end: d.hours.end }],
          timeOff: [{ start: at(d.timeOff.start), end: at(d.timeOff.end) }],
          busy: d.bookings.map((b) => ({ start: at(b.start), end: at(b.end) })),
        },
      ],
    });
    const local = day!.slots.map((s) => DateTime.fromISO(s.start).setZone(d.timezone).toFormat('HH:mm'));
    expect(local).toEqual([...d.slots]);
    expect(DateTime.fromISO(d.date).weekday).toBe(d.weekday);
  });

  it('"No double booking" claims 15 lock units and the next free time is right after the buffer', () => {
    const start = at(RACE_DEMO.start);
    const end = new Date(start.getTime() + (RACE_DEMO.serviceUnits + RACE_DEMO.bufferUnits) * 5 * 60_000);
    expect(lockUnits(start, end)).toHaveLength(15);
    expect(DateTime.fromJSDate(end, { zone: d.timezone }).toFormat('HH:mm')).toBe(RACE_DEMO.nextFree);
  });
});
