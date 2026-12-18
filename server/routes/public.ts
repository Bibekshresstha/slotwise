import { Router } from 'express';
import { SHARED_DEMO_SLUG } from '../../shared/constants.js';
import { availabilityQuerySchema, manageAvailabilityQuerySchema, publicBookingSchema, rescheduleSchema } from '../../shared/schemas.js';
import type { ManageBookingResponse } from '../../shared/types.js';
import { buildIcs } from '../lib/ics.js';
import { conflict, notFound } from '../lib/errors.js';
import { limitByIp } from '../lib/rate-limit.js';
import { hashToken } from '../lib/tokens.js';
import { parse } from '../lib/validate.js';
import { Booking, Business, Service, Staff } from '../models/index.js';
import { availabilityFor, qualifiedStaff } from '../services/availability.js';
import { cancelBooking, changeDeadline, createPublicBooking, customerCanChange, rescheduleBooking } from '../services/bookings.js';
import { ensureSharedDemo } from '../services/demo.js';
import { toPublicBookingDto } from '../services/serialize.js';

export const publicRouter = Router();

async function findBusiness(slug: string) {
  const normalized = slug.toLowerCase();
  if (normalized === SHARED_DEMO_SLUG) await ensureSharedDemo();
  const business = await Business.findOne({ slug: normalized });
  if (!business) throw notFound('BUSINESS_NOT_FOUND', 'There is no booking page at this address.');
  return business;
}

publicRouter.get('/:slug', async (req, res) => {
  const business = await findBusiness(String(req.params.slug));
  const [services, staff] = await Promise.all([
    Service.find({ businessId: business._id, archived: false, active: true }).sort({ position: 1, _id: 1 }),
    Staff.find({ businessId: business._id, archived: false, active: true }).sort({ position: 1, _id: 1 }),
  ]);
  res.json({
    business: {
      name: business.name,
      slug: business.slug,
      timezone: business.timezone,
      description: business.description,
      location: business.location,
      bookingWindowDays: business.bookingWindowDays,
      minNoticeMinutes: business.minNoticeMinutes,
      cancellationCutoffHours: business.cancellationCutoffHours,
      kind: business.kind,
    },
    services: services.map((s) => ({
      id: s._id.toString(),
      name: s.name,
      description: s.description,
      durationMinutes: s.durationMinutes,
      priceCents: s.priceCents,
      color: s.color,
    })),
    staff: staff.map((s) => ({
      id: s._id.toString(),
      name: s.name,
      color: s.color,
      serviceIds: s.serviceIds.map((id) => id.toString()),
    })),
  });
});

publicRouter.get('/:slug/availability', async (req, res) => {
  const business = await findBusiness(String(req.params.slug));
  const q = parse(availabilityQuerySchema, req.query);
  const service = await Service.findOne({ _id: q.serviceId, businessId: business._id, archived: false, active: true });
  if (!service) throw notFound('SERVICE_NOT_FOUND', 'That service is no longer offered.');
  const staff = await qualifiedStaff(business, service, q.staffId);
  const days = await availabilityFor({ business, service, staff, from: q.from, to: q.to, now: new Date() });
  res.json({
    timezone: business.timezone,
    from: q.from,
    to: q.to,
    days: days.map((d) => ({ date: d.date, slots: d.slots.map((s) => ({ start: s.start })) })),
  });
});

publicRouter.post(
  '/:slug/bookings',
  limitByIp('publicBookingsPerIp', 'Too many bookings from this network. Try again later or contact the business.'),
  async (req, res) => {
    const business = await findBusiness(String(req.params.slug));
    const input = parse(publicBookingSchema, req.body);
    const { booking, manageToken, staff } = await createPublicBooking({ business, input });
    res.status(201).json({ booking: toPublicBookingDto(booking, staff.name), manageToken });
  },
);

// ---------- manage links (/manage/:token) ----------

export const manageRouter = Router();

async function findByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw notFound('BOOKING_NOT_FOUND', 'This booking link is not valid.');
  const booking = await Booking.findOne({ manageTokenHash: hashToken(token) });
  if (!booking) throw notFound('BOOKING_NOT_FOUND', 'This booking link is not valid or the booking was removed.');
  const business = await Business.findById(booking.businessId);
  if (!business) throw notFound('BOOKING_NOT_FOUND', 'This booking link is not valid or the booking was removed.');
  return { booking, business };
}

async function manageView(token: string): Promise<ManageBookingResponse> {
  const { booking, business } = await findByToken(token);
  const staff = await Staff.findById(booking.staffId, { name: 1 }).lean();
  return {
    booking: {
      ...toPublicBookingDto(booking, staff?.name ?? 'Staff member'),
      serviceId: booking.serviceId.toString(),
      staffId: booking.staffId.toString(),
    },
    business: {
      name: business.name,
      slug: business.slug,
      timezone: business.timezone,
      location: business.location,
      cancellationCutoffHours: business.cancellationCutoffHours,
      bookingWindowDays: business.bookingWindowDays,
      kind: business.kind,
    },
    canChange: customerCanChange(business, booking),
    changeDeadline: changeDeadline(business, booking).toISOString(),
  };
}

manageRouter.get('/:token', async (req, res) => {
  res.json(await manageView(String(req.params.token)));
});

manageRouter.get('/:token/availability', async (req, res) => {
  const { booking, business } = await findByToken(String(req.params.token));
  const q = parse(manageAvailabilityQuerySchema, req.query);
  const service = await Service.findOne({ _id: booking.serviceId, businessId: business._id });
  if (!service) throw notFound('SERVICE_NOT_FOUND', 'That service is no longer offered.');
  const staff = await qualifiedStaff(business, service, booking.staffId.toString()).catch(() => []);
  const days = await availabilityFor({
    business,
    service,
    staff,
    from: q.from,
    to: q.to,
    now: new Date(),
    excludeBookingId: booking._id,
  });
  res.json({
    timezone: business.timezone,
    from: q.from,
    to: q.to,
    days: days.map((d) => ({ date: d.date, slots: d.slots.map((s) => ({ start: s.start })) })),
  });
});

manageRouter.post('/:token/cancel', async (req, res) => {
  const { booking, business } = await findByToken(String(req.params.token));
  if (!customerCanChange(business, booking)) {
    throw conflict(
      'CHANGE_WINDOW_CLOSED',
      booking.status === 'confirmed'
        ? `Online cancellation closes ${business.cancellationCutoffHours} hours before the appointment. Contact the business.`
        : 'This booking is no longer active.',
    );
  }
  await cancelBooking(booking, 'customer');
  res.json(await manageView(String(req.params.token)));
});

manageRouter.post('/:token/reschedule', async (req, res) => {
  const { booking, business } = await findByToken(String(req.params.token));
  const { start } = parse(rescheduleSchema, req.body);
  await rescheduleBooking({ business, booking, start: new Date(start) });
  res.json(await manageView(String(req.params.token)));
});

manageRouter.get('/:token/calendar.ics', async (req, res) => {
  const { booking, business } = await findByToken(String(req.params.token));
  const staff = await Staff.findById(booking.staffId, { name: 1 }).lean();
  const origin = `${req.protocol}://${req.get('host')}`;
  const ics = buildIcs({
    uid: `${booking._id.toString()}@slotwise`,
    start: booking.start,
    end: booking.end,
    summary: `${booking.serviceName} at ${business.name}`,
    description: `With ${staff?.name ?? 'your stylist'}. Manage or cancel: ${origin}/manage/${req.params.token}`,
    location: business.location,
    url: `${origin}/manage/${req.params.token}`,
    status: booking.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED',
    sequence: booking.rescheduleCount,
  });
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="appointment.ics"');
  res.send(ics);
});
