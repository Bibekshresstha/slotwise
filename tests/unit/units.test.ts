import { describe, expect, it } from 'vitest';
import { UNIT_MS, isUnitAligned, lockUnits } from '../../server/engine/units.js';

describe('lock units', () => {
  const start = new Date('2026-03-08T16:00:00Z');

  it('claims one unit per 5 minutes of occupied time', () => {
    const units = lockUnits(start, new Date(start.getTime() + 75 * 60_000)); // 60 min + 15 buffer
    expect(units).toHaveLength(15);
    expect(units[0]).toBe(start.getTime() / UNIT_MS);
  });

  it('gives back-to-back bookings disjoint units and overlapping bookings shared units', () => {
    const first = lockUnits(start, new Date(start.getTime() + 30 * 60_000));
    const next = lockUnits(new Date(start.getTime() + 30 * 60_000), new Date(start.getTime() + 60 * 60_000));
    const overlapping = lockUnits(new Date(start.getTime() + 25 * 60_000), new Date(start.getTime() + 45 * 60_000));
    expect(first.filter((u) => next.includes(u))).toEqual([]);
    expect(first.filter((u) => overlapping.includes(u))).toHaveLength(1);
  });

  it('rounds outward so a partial unit is still claimed', () => {
    expect(lockUnits(new Date(start.getTime() + 60_000), new Date(start.getTime() + 6 * 60_000))).toHaveLength(2);
  });

  it('detects unaligned instants', () => {
    expect(isUnitAligned(start)).toBe(true);
    expect(isUnitAligned(new Date(start.getTime() + 60_000))).toBe(false);
  });
});
