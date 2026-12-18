import { z } from 'zod';
import { LOCK_UNIT_MINUTES, PALETTE_HEX, RESERVED_SLUGS } from './constants.js';

// In the browser, skip Zod's eval-based fast path: the Content-Security-Policy forbids eval,
// and jitless mode also avoids the probe that would log a CSP violation.
if ('document' in globalThis) z.config({ jitless: true });

/** Minutes since midnight for "HH:MM" ("24:00" allowed as an end of day). */
export function timeToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function isValidTimeZone(zone: string): boolean {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

const clockTime = z
  .string()
  .regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Use a time like 09:30')
  .refine((t) => timeToMinutes(t) % LOCK_UNIT_MINUTES === 0, 'Use 5-minute steps');

export const weeklyIntervalSchema = z
  .object({
    day: z.number().int().min(1).max(7),
    start: clockTime,
    end: clockTime,
  })
  .refine((i) => timeToMinutes(i.start) < timeToMinutes(i.end), {
    message: 'Closing time must be after opening time',
    path: ['end'],
  });

export const weeklyHoursSchema = z
  .array(weeklyIntervalSchema)
  .max(28)
  .superRefine((intervals, ctx) => {
    for (let day = 1; day <= 7; day++) {
      const sorted = intervals
        .map((i, index) => ({ ...i, index }))
        .filter((i) => i.day === day)
        .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
      for (let k = 1; k < sorted.length; k++) {
        const prev = sorted[k - 1]!;
        const cur = sorted[k]!;
        if (timeToMinutes(cur.start) < timeToMinutes(prev.end)) {
          ctx.addIssue({ code: 'custom', message: 'Hours overlap on the same day', path: [cur.index, 'start'] });
        }
      }
    }
  });

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Use at least 3 characters')
  .max(40, 'Use 40 characters or fewer')
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'Use lowercase letters, numbers and single hyphens')
  .refine((s) => !s.includes('--'), 'Use single hyphens')
  .refine((s) => !RESERVED_SLUGS.has(s), 'That address is reserved. Try another.');

export const timezoneSchema = z.string().refine(isValidTimeZone, 'Choose a valid time zone');

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address'));
const personName = z.string().trim().min(1, 'Enter a name').max(80, 'Use 80 characters or fewer');
const isoDate = z.iso.date('Use a date like 2026-03-08');

export const colorSchema = z.enum(PALETTE_HEX, 'Choose one of the colours');

// ---------- Auth ----------

export const signupSchema = z.object({
  name: personName,
  email,
  password: z.string().min(10, 'Use at least 10 characters').max(200, 'Use 200 characters or fewer'),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(200),
});

// ---------- Business ----------

export const serviceInputSchema = z.object({
  name: z.string().trim().min(1, 'Enter a service name').max(80),
  description: z.string().trim().max(300).optional().default(''),
  durationMinutes: z
    .number()
    .int()
    .min(5, 'At least 5 minutes')
    .max(480, 'At most 8 hours')
    .multipleOf(LOCK_UNIT_MINUTES, 'Use 5-minute steps'),
  priceCents: z.number().int().min(0, 'Price cannot be negative').max(1_000_000, 'Price is too high'),
  bufferAfterMinutes: z
    .number()
    .int()
    .min(0)
    .max(120, 'At most 2 hours')
    .multipleOf(LOCK_UNIT_MINUTES, 'Use 5-minute steps')
    .default(0),
  color: colorSchema,
});
export type ServiceInput = z.infer<typeof serviceInputSchema>;

export const servicePatchSchema = serviceInputSchema.partial().extend({ active: z.boolean().optional() });

export const staffInputSchema = z.object({
  name: personName,
  color: colorSchema,
  serviceIds: z.array(objectIdSchema).max(100),
  weeklyHours: weeklyHoursSchema,
});
export type StaffInput = z.infer<typeof staffInputSchema>;

export const staffPatchSchema = staffInputSchema.partial().extend({ active: z.boolean().optional() });

export const timeOffInputSchema = z
  .object({
    startDate: isoDate,
    endDate: isoDate,
    reason: z.string().trim().max(120).optional().default(''),
  })
  .refine((t) => t.startDate <= t.endDate, { message: 'End date must be on or after the start date', path: ['endDate'] });

export const businessSettingsSchema = z.object({
  name: z.string().trim().min(1, 'Enter a business name').max(80),
  slug: slugSchema,
  timezone: timezoneSchema,
  description: z.string().trim().max(300).optional().default(''),
  location: z.string().trim().max(120).optional().default(''),
  bookingWindowDays: z.number().int().min(1, 'At least 1 day').max(365, 'At most 365 days'),
  minNoticeMinutes: z.number().int().min(0).max(10_080, 'At most 7 days'),
  cancellationCutoffHours: z.number().int().min(0).max(168, 'At most 7 days'),
});
export const businessPatchSchema = businessSettingsSchema.partial();

export const onboardingSchema = z.object({
  name: z.string().trim().min(1, 'Enter a business name').max(80),
  slug: slugSchema,
  timezone: timezoneSchema,
  service: serviceInputSchema.pick({ name: true, durationMinutes: true, priceCents: true }),
  weeklyHours: weeklyHoursSchema.min(1, 'Open at least one day'),
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;

// ---------- Bookings ----------

export const customerSchema = z.object({
  name: personName,
  email,
  phone: z
    .string()
    .trim()
    .min(7, 'Enter a phone number')
    .max(24, 'Phone number is too long')
    .regex(/^[+()\d][\d\s().-]*$/, 'Use digits, spaces and + ( ) - only'),
  note: z.string().trim().max(500, 'Use 500 characters or fewer').optional().default(''),
});

export const publicBookingSchema = z.object({
  serviceId: objectIdSchema,
  staffId: z.union([z.literal('any'), objectIdSchema]),
  start: z.iso.datetime({ offset: true }),
  customer: customerSchema,
});
export type PublicBookingInput = z.infer<typeof publicBookingSchema>;

export const availabilityQuerySchema = z
  .object({
    serviceId: objectIdSchema,
    staffId: z.union([z.literal('any'), objectIdSchema]).default('any'),
    from: isoDate,
    to: isoDate,
  })
  .refine((q) => q.from <= q.to, { message: '"to" must be on or after "from"', path: ['to'] })
  .refine((q) => daysBetween(q.from, q.to) <= 62, { message: 'Ask for at most 62 days at once', path: ['to'] });

export const manageAvailabilityQuerySchema = z
  .object({ from: isoDate, to: isoDate })
  .refine((q) => q.from <= q.to && daysBetween(q.from, q.to) <= 62, { message: 'Invalid range', path: ['to'] });

export const rescheduleSchema = z.object({ start: z.iso.datetime({ offset: true }) });

export const bookingStatusUpdateSchema = z.object({
  status: z.enum(['completed', 'no_show', 'cancelled']),
});

export const bookingListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['all', 'upcoming', 'confirmed', 'completed', 'no_show', 'cancelled']).default('all'),
  staffId: objectIdSchema.optional(),
  serviceId: objectIdSchema.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(['start', '-start']).default('-start'),
});
export type BookingListQuery = z.infer<typeof bookingListQuerySchema>;

export const calendarQuerySchema = z.object({
  start: isoDate,
  days: z.coerce.number().int().min(1).max(14).default(7),
});

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
