import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import {
  type AvailabilityQuery,
  type StaffSchedule,
  bookableDateRange,
  computeAvailability,
  rankStaffForAny,
  staffFreeAt,
} from '../../server/engine/slots.js';

const LA = 'America/Los_Angeles';
const at = (iso: string, zone = LA) => DateTime.fromISO(iso, { zone }).toJSDate();
const local = (iso: string, zone = LA) => DateTime.fromISO(iso, { zone: 'utc' }).setZone(zone).toFormat('yyyy-MM-dd HH:mm ZZ');

const allWeek = (start: string, end: string) => [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, start, end }));

function staffMember(id: string, overrides: Partial<StaffSchedule> = {}): StaffSchedule {
  return { id, weeklyHours: allWeek('09:00', '17:00'), timeOff: [], busy: [], ...overrides };
}

function query(overrides: Partial<AvailabilityQuery> = {}): AvailabilityQuery {
  return {
    timezone: LA,
    slotIntervalMinutes: 15,
    minNoticeMinutes: 0,
    bookingWindowDays: 60,
    from: '2026-01-13',
    to: '2026-01-13',
    now: at('2026-01-12T08:00'),
    durationMinutes: 60,
    bufferAfterMinutes: 0,
    staff: [staffMember('maya')],
    ...overrides,
  };
}

const startsOn = (q: AvailabilityQuery, date = q.from) =>
  computeAvailability(q)
    .find((d) => d.date === date)!
    .slots.map((s) => DateTime.fromISO(s.start).setZone(q.timezone).toFormat('HH:mm'));

describe('computeAvailability: basics', () => {
  it('steps through opening hours and keeps the service inside them', () => {
    const slots = startsOn(query());
    expect(slots[0]).toBe('09:00');
    expect(slots.at(-1)).toBe('16:00');
    expect(slots).toHaveLength(29); // 09:00 .. 16:00 every 15 minutes
  });

  it('returns UTC instants that match the business wall clock (PST is UTC-8 in January)', () => {
    const [day] = computeAvailability(query());
    expect(day!.slots[0]!.start).toBe('2026-01-13T17:00:00.000Z');
  });

  it('returns no slots for a service longer than the opening hours', () => {
    expect(startsOn(query({ durationMinutes: 540 }))).toEqual([]);
  });

  it('lets the buffer run past closing time but not the service itself', () => {
    const slots = startsOn(query({ durationMinutes: 60, bufferAfterMinutes: 15 }));
    expect(slots.at(-1)).toBe('16:00');
  });

  it('supports split shifts (lunch break)', () => {
    const q = query({
      durationMinutes: 60,
      slotIntervalMinutes: 60,
      staff: [
        staffMember('maya', {
          weeklyHours: [
            { day: 2, start: '09:00', end: '12:00' },
            { day: 2, start: '13:00', end: '17:00' },
          ],
        }),
      ],
    });
    expect(startsOn(q)).toEqual(['09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00']);
  });

  it('returns an entry for every requested day, empty when closed', () => {
    const q = query({
      from: '2026-01-12',
      to: '2026-01-18',
      staff: [staffMember('maya', { weeklyHours: [{ day: 3, start: '09:00', end: '12:00' }] })],
    });
    const days = computeAvailability(q);
    expect(days.map((d) => d.date)).toEqual([
      '2026-01-12',
      '2026-01-13',
      '2026-01-14',
      '2026-01-15',
      '2026-01-16',
      '2026-01-17',
      '2026-01-18',
    ]);
    expect(days.filter((d) => d.slots.length > 0).map((d) => d.date)).toEqual(['2026-01-14']);
  });
});

describe('computeAvailability: daylight saving time in America/Los_Angeles', () => {
  it('keeps 09:00 local on spring-forward day (2026-03-08), which moves from UTC-8 to UTC-7', () => {
    const before = computeAvailability(query({ from: '2026-03-07', to: '2026-03-07', now: at('2026-03-01T00:00') }));
    const after = computeAvailability(query({ from: '2026-03-08', to: '2026-03-08', now: at('2026-03-01T00:00') }));
    expect(before[0]!.slots[0]!.start).toBe('2026-03-07T17:00:00.000Z');
    expect(after[0]!.slots[0]!.start).toBe('2026-03-08T16:00:00.000Z');
    expect(after[0]!.slots).toHaveLength(29);
  });

  it('never offers a local time that does not exist (02:00-02:59 on 2026-03-08)', () => {
    const q = query({
      from: '2026-03-08',
      to: '2026-03-08',
      now: at('2026-03-01T00:00'),
      durationMinutes: 30,
      slotIntervalMinutes: 30,
      staff: [staffMember('night', { weeklyHours: [{ day: 7, start: '01:00', end: '04:00' }] })],
    });
    // 01:00-04:00 local is only two real hours that night.
    expect(startsOn(q)).toEqual(['01:00', '01:30', '03:00', '03:30']);
  });

  it('counts the repeated hour on fall-back day (2026-11-01) as real time', () => {
    const q = query({
      from: '2026-11-01',
      to: '2026-11-01',
      now: at('2026-10-25T00:00'),
      durationMinutes: 60,
      slotIntervalMinutes: 60,
      staff: [staffMember('night', { weeklyHours: [{ day: 7, start: '01:00', end: '03:00' }] })],
    });
    const slots = computeAvailability(q)[0]!.slots.map((s) => local(s.start));
    // 01:00-03:00 local is three real hours: 01:00 PDT, 01:00 PST, 02:00 PST.
    expect(slots).toEqual(['2026-11-01 01:00 -07:00', '2026-11-01 01:00 -08:00', '2026-11-01 02:00 -08:00']);
  });

  it('measures a booking across the spring-forward gap in real minutes', () => {
    // A 120-minute booking from 00:30 PST ends at 03:30 PDT (two real hours later).
    const busyStart = at('2026-03-08T00:30');
    const busy = [{ start: busyStart, end: new Date(busyStart.getTime() + 120 * 60_000) }];
    const q = query({
      from: '2026-03-08',
      to: '2026-03-08',
      now: at('2026-03-01T00:00'),
      durationMinutes: 30,
      slotIntervalMinutes: 30,
      staff: [staffMember('night', { weeklyHours: [{ day: 7, start: '00:00', end: '05:00' }], busy })],
    });
    expect(startsOn(q)).toEqual(['00:00', '03:30', '04:00', '04:30']);
  });
});

describe('computeAvailability: buffers', () => {
  const existing = { start: at('2026-01-13T12:00'), end: at('2026-01-13T13:15') }; // 60 min + 15 buffer

  it('blocks an existing booking including its buffer', () => {
    const slots = startsOn(query({ slotIntervalMinutes: 15, staff: [staffMember('maya', { busy: [existing] })] }));
    expect(slots).not.toContain('12:00');
    expect(slots).not.toContain('13:00');
    expect(slots).toContain('13:15');
  });

  it("does not let a new booking's buffer run into the next booking", () => {
    const withBuffer = startsOn(
      query({ bufferAfterMinutes: 15, staff: [staffMember('maya', { busy: [existing] })] }),
    );
    expect(withBuffer).toContain('10:45'); // 10:45-11:45, buffer to 12:00
    expect(withBuffer).not.toContain('11:00'); // buffer would end at 12:15
    const noBuffer = startsOn(query({ bufferAfterMinutes: 0, staff: [staffMember('maya', { busy: [existing] })] }));
    expect(noBuffer).toContain('11:00');
  });
});

describe('computeAvailability: minimum notice and booking window', () => {
  it('hides starts sooner than the minimum notice', () => {
    const q = query({ now: at('2026-01-13T10:05'), minNoticeMinutes: 120 });
    expect(startsOn(q)[0]).toBe('12:15');
  });

  it('hides past days and days beyond the booking window', () => {
    const q = query({ now: at('2026-01-13T08:00'), bookingWindowDays: 7, from: '2026-01-12', to: '2026-01-21' });
    const open = computeAvailability(q)
      .filter((d) => d.slots.length > 0)
      .map((d) => d.date);
    expect(open).toEqual([
      '2026-01-13',
      '2026-01-14',
      '2026-01-15',
      '2026-01-16',
      '2026-01-17',
      '2026-01-18',
      '2026-01-19',
    ]);
  });

  it('uses the business time zone for "today", not UTC', () => {
    // 2026-01-14 03:00 UTC is still 2026-01-13 19:00 in Los Angeles.
    const range = bookableDateRange({ timezone: LA, bookingWindowDays: 1 }, new Date('2026-01-14T03:00:00Z'));
    expect(range).toEqual({ first: '2026-01-13', last: '2026-01-13' });
  });
});

describe('computeAvailability: time off', () => {
  it('removes a whole day of time off', () => {
    const timeOff = [{ start: at('2026-01-13T00:00'), end: at('2026-01-14T00:00') }];
    expect(startsOn(query({ staff: [staffMember('maya', { timeOff })] }))).toEqual([]);
  });

  it('removes only the slots that overlap partial time off', () => {
    const timeOff = [{ start: at('2026-01-13T12:00'), end: at('2026-01-13T13:00') }];
    const slots = startsOn(query({ staff: [staffMember('maya', { timeOff })] }));
    expect(slots).toContain('11:00');
    expect(slots).not.toContain('11:15');
    expect(slots).not.toContain('12:30');
    expect(slots).toContain('13:00');
  });
});

describe('"Any available" staff', () => {
  const busyMaya = { start: at('2026-01-13T10:00'), end: at('2026-01-13T11:00') };

  it('lists only the staff who are free for each slot', () => {
    const q = query({ staff: [staffMember('maya', { busy: [busyMaya] }), staffMember('theo')] });
    const day = computeAvailability(q)[0]!;
    expect(day.slots.find((s) => s.start === at('2026-01-13T10:00').toISOString())!.staffIds).toEqual(['theo']);
    expect(day.slots.find((s) => s.start === at('2026-01-13T09:00').toISOString())!.staffIds).toEqual([
      'maya',
      'theo',
    ]);
  });

  it('offers a slot when at least one person is free', () => {
    const q = query({
      staff: [staffMember('maya', { busy: [busyMaya] }), staffMember('theo', { busy: [busyMaya] })],
    });
    expect(staffFreeAt(q, at('2026-01-13T10:00'))).toEqual([]);
    expect(staffFreeAt(q, at('2026-01-13T11:00'))).toEqual(['maya', 'theo']);
  });

  it('prefers the person with the fewest bookings that day, then staff order', () => {
    expect(rankStaffForAny(['maya', 'theo', 'rosa'], { maya: 3, theo: 1, rosa: 1 }, ['maya', 'theo', 'rosa'])).toEqual([
      'theo',
      'rosa',
      'maya',
    ]);
    expect(rankStaffForAny(['rosa', 'maya'], {}, ['maya', 'theo', 'rosa'])).toEqual(['maya', 'rosa']);
  });

  it('rejects a start time that is not on the slot grid', () => {
    expect(staffFreeAt(query(), at('2026-01-13T09:07'))).toEqual([]);
  });
});

describe('computeAvailability: zones with non-hour offsets', () => {
  it('handles Asia/Kathmandu (UTC+05:45) on the same 5-minute lock grid', () => {
    const q = query({ timezone: 'Asia/Kathmandu', now: new Date('2026-01-12T00:00:00Z') });
    const first = computeAvailability(q)[0]!.slots[0]!.start;
    expect(first).toBe('2026-01-13T03:15:00.000Z'); // 09:00 local
    expect(new Date(first).getTime() % (5 * 60_000)).toBe(0);
  });
});
