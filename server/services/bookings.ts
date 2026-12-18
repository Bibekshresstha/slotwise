import mongoose, { type ClientSession, type HydratedDocument, Types } from 'mongoose';
import type { PublicBookingInput } from '../../shared/schemas.js';
import { localDateOf, localDayBounds, rankStaffForAny, staffFreeAt } from '../engine/slots.js';
import { isUnitAligned, lockUnits } from '../engine/units.js';
import { AppError, conflict, isDuplicateKeyError, notFound } from '../lib/errors.js';
import { createManageToken } from '../lib/tokens.js';
import {
  Booking,
  type BookingDoc,
  type BusinessDoc,
  Service,
  type ServiceDoc,
  SlotLock,
  type StaffDoc,
} from '../models/index.js';
import { loadSchedules, qualifiedStaff, rulesOf } from './availability.js';

const DAY_MS = 86_400_000;

/** How long booking documents live: sandboxes vanish with the sandbox, shared-demo bookings after a week. */
function bookingExpiry(business: BusinessDoc, end: Date): Date | null {
  if (business.kind === 'sandbox') return business.expiresAt;
  if (business.kind === 'demo') return new Date(end.getTime() + 7 * DAY_MS);
  return null;
}

/** Locks are only useful until the slot is in the past; a day later the TTL monitor removes them. */
function lockExpiry(business: BusinessDoc, blockedUntil: Date): Date {
  const afterSlot = new Date(blockedUntil.getTime() + DAY_MS);
  if (business.kind === 'sandbox' && business.expiresAt && business.expiresAt < afterSlot) return business.expiresAt;
  return afterSlot;
}

export function lockDocs(
  business: HydratedDocument<BusinessDoc> | (BusinessDoc & { _id: Types.ObjectId }),
  booking: { _id: Types.ObjectId; staffId: Types.ObjectId; start: Date; blockedUntil: Date },
) {
  const expiresAt = lockExpiry(business, booking.blockedUntil);
  return lockUnits(booking.start, booking.blockedUntil).map((unit) => ({
    staffId: booking.staffId,
    unit,
    bookingId: booking._id,
    businessId: business._id,
    expiresAt,
  }));
}

async function inTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  let result: T | undefined;
  await mongoose.connection.transaction(async (session) => {
    result = await work(session);
  });
  return result as T;
}

/**
 * Insert a booking and claim its 5-minute lock units in one transaction. If any unit is
 * already claimed for that staff member, the unique index rejects the insert, the
 * transaction aborts and nothing is written.
 */
async function insertWithLocks(
  business: HydratedDocument<BusinessDoc>,
  data: Omit<BookingDoc, '_id' | 'createdAt' | 'updatedAt'>,
): Promise<HydratedDocument<BookingDoc>> {
  return inTransaction(async (session) => {
    const _id = new Types.ObjectId();
    const [booking] = await Booking.create([{ ...data, _id }], { session });
    await SlotLock.insertMany(lockDocs(business, { ...data, _id }), { session });
    return booking!;
  });
}

export const SLOT_TAKEN_MESSAGE = 'Someone just booked that time. Please pick another time.';

export async function createPublicBooking(options: {
  business: HydratedDocument<BusinessDoc>;
  input: PublicBookingInput;
  now?: Date;
}): Promise<{ booking: HydratedDocument<BookingDoc>; manageToken: string; staff: HydratedDocument<StaffDoc> }> {
  const { business, input } = options;
  const now = options.now ?? new Date();
  const service = await Service.findOne({
    _id: input.serviceId,
    businessId: business._id,
    archived: false,
    active: true,
  });
  if (!service) throw notFound('SERVICE_NOT_FOUND', 'That service is no longer offered.');

  const staff = await qualifiedStaff(business, service, input.staffId);
  const start = new Date(input.start);
  if (!isUnitAligned(start) || staff.length === 0) {
    throw conflict('SLOT_UNAVAILABLE', 'That time is not available. Please pick another time.');
  }

  const date = localDateOf(start, business.timezone);
  const schedules = await loadSchedules(business, staff, date, date);
  const free = staffFreeAt(
    {
      ...rulesOf(business),
      now,
      durationMinutes: service.durationMinutes,
      bufferAfterMinutes: service.bufferAfterMinutes,
      staff: schedules,
    },
    start,
  );
  if (free.length === 0) {
    throw conflict('SLOT_UNAVAILABLE', 'That time is no longer available. Please pick another time.');
  }

  let candidates = free;
  if (input.staffId === 'any') {
    const day = localDayBounds(date, business.timezone);
    const load = await Booking.aggregate<{ _id: Types.ObjectId; count: number }>([
      {
        $match: {
          businessId: business._id,
          staffId: { $in: free.map((id) => new Types.ObjectId(id)) },
          status: { $ne: 'cancelled' },
          start: { $gte: day.start, $lt: day.end },
        },
      },
      { $group: { _id: '$staffId', count: { $sum: 1 } } },
    ]);
    const counts = Object.fromEntries(load.map((l) => [l._id.toString(), l.count]));
    candidates = rankStaffForAny(free, counts, staff.map((s) => s._id.toString()));
  }

  const end = new Date(start.getTime() + service.durationMinutes * 60_000);
  const blockedUntil = new Date(end.getTime() + service.bufferAfterMinutes * 60_000);
  const { token, hash } = createManageToken();

  for (const staffId of candidates) {
    try {
      const booking = await insertWithLocks(business, {
        businessId: business._id,
        serviceId: service._id,
        staffId: new Types.ObjectId(staffId),
        start,
        end,
        blockedUntil,
        status: 'confirmed',
        serviceName: service.name,
        durationMinutes: service.durationMinutes,
        priceCents: service.priceCents,
        customer: { ...input.customer, note: input.customer.note ?? '' },
        manageTokenHash: hash,
        source: 'public',
        rescheduleCount: 0,
        cancelledAt: null,
        cancelledBy: null,
        expiresAt: bookingExpiry(business, end),
      });
      return { booking, manageToken: token, staff: staff.find((s) => s._id.toString() === staffId)! };
    } catch (err) {
      if (isDuplicateKeyError(err)) continue; // that person was just taken; try the next one
      throw err;
    }
  }
  throw conflict('SLOT_TAKEN', SLOT_TAKEN_MESSAGE);
}

export async function cancelBooking(
  booking: HydratedDocument<BookingDoc>,
  by: 'customer' | 'owner',
  now = new Date(),
): Promise<HydratedDocument<BookingDoc>> {
  return inTransaction(async (session) => {
    const updated = await Booking.findOneAndUpdate(
      { _id: booking._id, status: 'confirmed' },
      { $set: { status: 'cancelled', cancelledAt: now, cancelledBy: by } },
      { returnDocument: 'after', session },
    );
    if (!updated) throw conflict('NOT_CANCELLABLE', 'Only confirmed bookings can be cancelled.');
    await SlotLock.deleteMany({ bookingId: booking._id }, { session });
    return updated;
  });
}

/** Owner status changes. Cancelling releases the time; completed and no-show need the start to have passed. */
export async function setBookingStatus(
  booking: HydratedDocument<BookingDoc>,
  status: 'completed' | 'no_show' | 'cancelled',
  now = new Date(),
): Promise<HydratedDocument<BookingDoc>> {
  if (status === 'cancelled') {
    if (booking.end <= now) throw conflict('INVALID_TRANSITION', 'Past bookings cannot be cancelled. Mark them as completed or no-show.');
    return cancelBooking(booking, 'owner', now);
  }
  if (booking.status === 'cancelled') throw conflict('INVALID_TRANSITION', 'This booking was cancelled.');
  if (booking.start > now) {
    throw conflict('TOO_EARLY', 'You can mark a booking completed or no-show once it has started.');
  }
  const updated = await Booking.findOneAndUpdate(
    { _id: booking._id, status: { $in: ['confirmed', 'completed', 'no_show'] } },
    { $set: { status } },
    { returnDocument: 'after' },
  );
  if (!updated) throw conflict('INVALID_TRANSITION', 'This booking can no longer be changed.');
  return updated;
}

export function changeDeadline(business: BusinessDoc, booking: BookingDoc): Date {
  return new Date(booking.start.getTime() - business.cancellationCutoffHours * 3_600_000);
}

export function customerCanChange(business: BusinessDoc, booking: BookingDoc, now = new Date()): boolean {
  return booking.status === 'confirmed' && now < changeDeadline(business, booking);
}

export async function rescheduleBooking(options: {
  business: HydratedDocument<BusinessDoc>;
  booking: HydratedDocument<BookingDoc>;
  start: Date;
  now?: Date;
}): Promise<HydratedDocument<BookingDoc>> {
  const { business, booking, start } = options;
  const now = options.now ?? new Date();
  if (!customerCanChange(business, booking, now)) {
    throw conflict(
      'CHANGE_WINDOW_CLOSED',
      `Changes close ${business.cancellationCutoffHours} hours before the appointment. Contact the business to change it.`,
    );
  }
  const service = await Service.findOne({ _id: booking.serviceId, businessId: business._id });
  const staff = service ? await qualifiedStaff(business, service, booking.staffId.toString()).catch(() => []) : [];
  if (!service || staff.length === 0) {
    throw conflict('SLOT_UNAVAILABLE', 'This booking can no longer be moved online. Contact the business.');
  }
  if (!isUnitAligned(start)) throw conflict('SLOT_UNAVAILABLE', 'That time is not available. Please pick another time.');

  const date = localDateOf(start, business.timezone);
  const schedules = await loadSchedules(business, staff, date, date, booking._id);
  const free = staffFreeAt(
    {
      ...rulesOf(business),
      now,
      durationMinutes: booking.durationMinutes,
      bufferAfterMinutes: service.bufferAfterMinutes,
      staff: schedules,
    },
    start,
  );
  if (free.length === 0) throw conflict('SLOT_UNAVAILABLE', 'That time is no longer available. Please pick another time.');

  const end = new Date(start.getTime() + booking.durationMinutes * 60_000);
  const blockedUntil = new Date(end.getTime() + service.bufferAfterMinutes * 60_000);
  try {
    return await inTransaction(async (session) => {
      await SlotLock.deleteMany({ bookingId: booking._id }, { session });
      await SlotLock.insertMany(
        lockDocs(business, { _id: booking._id, staffId: booking.staffId, start, blockedUntil }),
        { session },
      );
      const updated = await Booking.findOneAndUpdate(
        { _id: booking._id, status: 'confirmed', start: booking.start },
        {
          $set: { start, end, blockedUntil, expiresAt: bookingExpiry(business, end) },
          $inc: { rescheduleCount: 1 },
        },
        { returnDocument: 'after', session },
      );
      if (!updated) throw conflict('BOOKING_CHANGED', 'This booking was changed elsewhere. Reload and try again.');
      return updated;
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) throw conflict('SLOT_TAKEN', SLOT_TAKEN_MESSAGE);
    throw err;
  }
}

export function assertOwnerCanSee(booking: BookingDoc | null, business: BusinessDoc & { _id: Types.ObjectId }) {
  if (!booking || !booking.businessId.equals(business._id)) {
    throw new AppError(404, 'NOT_FOUND', 'Booking not found.');
  }
}

export type { ServiceDoc };
