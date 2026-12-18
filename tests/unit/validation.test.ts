import { describe, expect, it } from 'vitest';
import {
  availabilityQuerySchema,
  bookingListQuerySchema,
  businessSettingsSchema,
  publicBookingSchema,
  serviceInputSchema,
  signupSchema,
  slugSchema,
  timeOffInputSchema,
  weeklyHoursSchema,
} from '../../shared/schemas.js';

const validBooking = {
  serviceId: '64b7f0c2a1b2c3d4e5f60718',
  staffId: 'any',
  start: '2026-03-08T16:00:00.000Z',
  customer: { name: 'Avery Example', email: 'Avery@Example.com ', phone: '(503) 555-0142', note: '' },
};

describe('validation schemas', () => {
  it('normalises email case and whitespace', () => {
    const parsed = signupSchema.parse({ name: 'Sam', email: '  Sam@Example.COM ', password: 'correct horse battery' });
    expect(parsed.email).toBe('sam@example.com');
  });

  it('rejects short passwords with a readable message', () => {
    const result = signupSchema.safeParse({ name: 'Sam', email: 'sam@example.com', password: 'short' });
    expect(result.success).toBe(false);
    expect(result.error!.issues[0]!.message).toBe('Use at least 10 characters');
  });

  it('accepts a valid public booking and "any" staff', () => {
    const parsed = publicBookingSchema.parse(validBooking);
    expect(parsed.customer.email).toBe('avery@example.com');
    expect(parsed.staffId).toBe('any');
  });

  it('rejects a bad phone number, a bad id and a date without a time', () => {
    expect(publicBookingSchema.safeParse({ ...validBooking, customer: { ...validBooking.customer, phone: 'call me' } }).success).toBe(false);
    expect(publicBookingSchema.safeParse({ ...validBooking, serviceId: 'nope' }).success).toBe(false);
    expect(publicBookingSchema.safeParse({ ...validBooking, start: '2026-03-08' }).success).toBe(false);
  });

  it('validates slugs and blocks reserved ones', () => {
    expect(slugSchema.parse('  Juniper-Hair ')).toBe('juniper-hair');
    expect(slugSchema.safeParse('juniper--hair').success).toBe(false);
    expect(slugSchema.safeParse('-juniper').success).toBe(false);
    expect(slugSchema.safeParse('api').success).toBe(false);
    expect(slugSchema.safeParse('juniper-demo').success).toBe(false);
  });

  it('requires durations and buffers in 5-minute steps', () => {
    const base = { name: 'Cut', durationMinutes: 45, priceCents: 4500, bufferAfterMinutes: 10, color: '#2a78d6' };
    expect(serviceInputSchema.safeParse(base).success).toBe(true);
    expect(serviceInputSchema.safeParse({ ...base, durationMinutes: 47 }).success).toBe(false);
    expect(serviceInputSchema.safeParse({ ...base, bufferAfterMinutes: 7 }).success).toBe(false);
    expect(serviceInputSchema.safeParse({ ...base, color: '#123456' }).success).toBe(false);
  });

  it('rejects weekly hours that end before they start or overlap', () => {
    expect(weeklyHoursSchema.safeParse([{ day: 1, start: '17:00', end: '09:00' }]).success).toBe(false);
    expect(
      weeklyHoursSchema.safeParse([
        { day: 1, start: '09:00', end: '13:00' },
        { day: 1, start: '12:00', end: '17:00' },
      ]).success,
    ).toBe(false);
    expect(
      weeklyHoursSchema.safeParse([
        { day: 1, start: '09:00', end: '12:00' },
        { day: 1, start: '13:00', end: '24:00' },
      ]).success,
    ).toBe(true);
  });

  it('rejects unknown time zones', () => {
    const base = { name: 'Juniper', slug: 'juniper', bookingWindowDays: 30, minNoticeMinutes: 60, cancellationCutoffHours: 24 };
    expect(businessSettingsSchema.safeParse({ ...base, timezone: 'America/Los_Angeles' }).success).toBe(true);
    expect(businessSettingsSchema.safeParse({ ...base, timezone: 'Mars/Olympus_Mons' }).success).toBe(false);
  });

  it('coerces list query strings and caps the page size', () => {
    expect(bookingListQuerySchema.parse({ page: '2', pageSize: '10' })).toMatchObject({ page: 2, pageSize: 10, status: 'all' });
    expect(bookingListQuerySchema.safeParse({ pageSize: '500' }).success).toBe(false);
  });

  it('limits availability ranges and time-off order', () => {
    const q = { serviceId: '64b7f0c2a1b2c3d4e5f60718', from: '2026-01-01', to: '2026-01-31' };
    expect(availabilityQuerySchema.safeParse(q).success).toBe(true);
    expect(availabilityQuerySchema.safeParse({ ...q, to: '2026-06-01' }).success).toBe(false);
    expect(timeOffInputSchema.safeParse({ startDate: '2026-01-05', endDate: '2026-01-04' }).success).toBe(false);
  });
});
