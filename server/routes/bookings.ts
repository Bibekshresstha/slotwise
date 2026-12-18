import { Router } from 'express';
import type { QueryFilter } from 'mongoose';
import { bookingListQuerySchema, bookingStatusUpdateSchema, calendarQuerySchema } from '../../shared/schemas.js';
import { addDays, localDayBounds } from '../engine/slots.js';
import { currentBusiness, requireBusiness, requireUser } from '../lib/auth.js';
import { parse, parseId } from '../lib/validate.js';
import { Booking, type BookingDoc, Staff } from '../models/index.js';
import { assertOwnerCanSee, setBookingStatus } from '../services/bookings.js';
import { dashboardSummary } from '../services/dashboard.js';
import { staffLookup, toBookingDto, toStaffDto } from '../services/serialize.js';

export const bookingsRouter = Router();
bookingsRouter.use(requireUser, requireBusiness);

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

bookingsRouter.get('/', async (req, res) => {
  const business = currentBusiness(req);
  const q = parse(bookingListQuerySchema, req.query);
  const filter: Record<string, unknown> = { businessId: business._id };
  if (q.status === 'upcoming') {
    filter.status = 'confirmed';
    filter.start = { $gte: new Date() };
  } else if (q.status !== 'all') {
    filter.status = q.status;
  }
  if (q.staffId) filter.staffId = q.staffId;
  if (q.serviceId) filter.serviceId = q.serviceId;
  if (q.from || q.to) {
    const range: Record<string, Date> = {};
    if (q.from) range.$gte = localDayBounds(q.from, business.timezone).start;
    if (q.to) range.$lt = localDayBounds(q.to, business.timezone).end;
    if (q.status === 'upcoming' && range.$gte && range.$gte < new Date()) range.$gte = new Date();
    filter.start = { ...((filter.start as Record<string, Date> | undefined) ?? {}), ...range };
  }
  if (q.q) {
    const re = new RegExp(escapeRegex(q.q), 'i');
    filter.$or = [{ 'customer.name': re }, { 'customer.email': re }, { 'customer.phone': re }, { serviceName: re }];
  }
  const direction = q.sort === 'start' ? 1 : -1;
  const [total, bookings, staff] = await Promise.all([
    Booking.countDocuments(filter as QueryFilter<BookingDoc>),
    Booking.find(filter as QueryFilter<BookingDoc>)
      .sort({ start: direction, _id: direction })
      .skip((q.page - 1) * q.pageSize)
      .limit(q.pageSize),
    Staff.find({ businessId: business._id }),
  ]);
  const lookup = staffLookup(staff);
  res.json({
    data: bookings.map((b) => toBookingDto(b, lookup)),
    pagination: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) },
  });
});

bookingsRouter.get('/:id', async (req, res) => {
  const business = currentBusiness(req);
  const booking = await Booking.findOne({ _id: parseId(req.params.id, 'Booking'), businessId: business._id });
  assertOwnerCanSee(booking, business);
  const staff = await Staff.find({ businessId: business._id });
  res.json({ booking: toBookingDto(booking!, staffLookup(staff)) });
});

bookingsRouter.patch('/:id', async (req, res) => {
  const business = currentBusiness(req);
  const booking = await Booking.findOne({ _id: parseId(req.params.id, 'Booking'), businessId: business._id });
  assertOwnerCanSee(booking, business);
  const { status } = parse(bookingStatusUpdateSchema, req.body);
  const updated = await setBookingStatus(booking!, status);
  const staff = await Staff.find({ businessId: business._id });
  res.json({ booking: toBookingDto(updated, staffLookup(staff)) });
});

export const dashboardRouter = Router();
dashboardRouter.use(requireUser, requireBusiness);

dashboardRouter.get('/summary', async (req, res) => {
  res.json(await dashboardSummary(currentBusiness(req)));
});

dashboardRouter.get('/calendar', async (req, res) => {
  const business = currentBusiness(req);
  const { start, days } = parse(calendarQuerySchema, req.query);
  const from = localDayBounds(start, business.timezone).start;
  const to = localDayBounds(addDays(start, days - 1), business.timezone).end;
  const [bookings, staff] = await Promise.all([
    Booking.find({ businessId: business._id, status: { $ne: 'cancelled' }, start: { $gte: from, $lt: to } }).sort({ start: 1 }),
    Staff.find({ businessId: business._id, archived: false }).sort({ position: 1 }),
  ]);
  const lookup = staffLookup(await Staff.find({ businessId: business._id }));
  res.json({
    timezone: business.timezone,
    start,
    days,
    bookings: bookings.map((b) => toBookingDto(b, lookup)),
    staff: staff.map(toStaffDto),
  });
});
