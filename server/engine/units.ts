import { LOCK_UNIT_MINUTES } from '../../shared/constants.js';

/**
 * The double-booking guarantee works on fixed 5-minute units of real time. A booking that
 * occupies [start, end + buffer) claims every unit it touches; a unique index on
 * (staffId, unit) means two bookings for the same person can never claim the same unit.
 */
export const UNIT_MS = LOCK_UNIT_MINUTES * 60_000;

export function lockUnits(start: Date, end: Date): number[] {
  const first = Math.floor(start.getTime() / UNIT_MS);
  const last = Math.ceil(end.getTime() / UNIT_MS); // exclusive
  const units: number[] = [];
  for (let u = first; u < last; u++) units.push(u);
  return units;
}

export function isUnitAligned(instant: Date): boolean {
  return instant.getTime() % UNIT_MS === 0;
}
