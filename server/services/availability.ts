import type { HydratedDocument, Types } from 'mongoose';
import {
  type AvailabilityRules,
  type DayAvailability,
  type StaffSchedule,
  addDays,
  computeAvailability,
  localDayBounds,
} from '../engine/slots.js';
import { Booking, type BusinessDoc, type ServiceDoc, Staff, type StaffDoc } from '../models/index.js';
import { notFound } from '../lib/errors.js';

export function rulesOf(business: BusinessDoc): AvailabilityRules {
  return {
    timezone: business.timezone,
    slotIntervalMinutes: business.slotIntervalMinutes,
    minNoticeMinutes: business.minNoticeMinutes,
    bookingWindowDays: business.bookingWindowDays,
  };
}

/** Active staff who can perform the service, optionally narrowed to one person. */
export async function qualifiedStaff(
  business: HydratedDocument<BusinessDoc>,
  service: HydratedDocument<ServiceDoc>,
  staffId: string | 'any',
): Promise<HydratedDocument<StaffDoc>[]> {
  const filter: Record<string, unknown> = {
    businessId: business._id,
    archived: false,
    active: true,
    serviceIds: service._id,
  };
  if (staffId !== 'any') filter._id = staffId;
  const staff = await Staff.find(filter).sort({ position: 1, _id: 1 });
  if (staffId !== 'any' && staff.length === 0) {
    throw notFound('STAFF_NOT_FOUND', 'That staff member does not offer this service.');
  }
  return staff;
}

/**
 * Load each staff member's schedule for a local date range: weekly hours, time off and the
 * bookings that keep them busy (padded by a day either side for bookings that cross midnight).
 */
export async function loadSchedules(
  business: BusinessDoc,
  staff: HydratedDocument<StaffDoc>[],
  from: string,
  to: string,
  excludeBookingId?: Types.ObjectId,
): Promise<StaffSchedule[]> {
  const rangeStart = localDayBounds(addDays(from, -1), business.timezone).start;
  const rangeEnd = localDayBounds(addDays(to, 1), business.timezone).end;
  const filter: Record<string, unknown> = {
    staffId: { $in: staff.map((s) => s._id) },
    status: { $ne: 'cancelled' },
    start: { $lt: rangeEnd },
    blockedUntil: { $gt: rangeStart },
  };
  if (excludeBookingId) filter._id = { $ne: excludeBookingId };
  const bookings = await Booking.find(filter, { staffId: 1, start: 1, blockedUntil: 1 }).lean();

  return staff.map((member) => {
    const id = member._id.toString();
    return {
      id,
      weeklyHours: member.weeklyHours.map((i) => ({ day: i.day, start: i.start, end: i.end })),
      timeOff: member.timeOff.map((t) => ({ start: t.start, end: t.end })),
      busy: bookings
        .filter((b) => b.staffId.toString() === id)
        .map((b) => ({ start: b.start, end: b.blockedUntil })),
    };
  });
}

export async function availabilityFor(options: {
  business: HydratedDocument<BusinessDoc>;
  service: HydratedDocument<ServiceDoc>;
  staff: HydratedDocument<StaffDoc>[];
  from: string;
  to: string;
  now: Date;
  excludeBookingId?: Types.ObjectId;
}): Promise<DayAvailability[]> {
  const { business, service, staff, from, to, now, excludeBookingId } = options;
  const schedules = await loadSchedules(business, staff, from, to, excludeBookingId);
  return computeAvailability({
    ...rulesOf(business),
    from,
    to,
    now,
    durationMinutes: service.durationMinutes,
    bufferAfterMinutes: service.bufferAfterMinutes,
    staff: schedules,
  });
}
