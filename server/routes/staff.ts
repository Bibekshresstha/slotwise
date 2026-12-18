import { Router } from 'express';
import { Types } from 'mongoose';
import { pageQuerySchema, staffInputSchema, staffPatchSchema, timeOffInputSchema } from '../../shared/schemas.js';
import { localDayBounds } from '../engine/slots.js';
import { currentBusiness, requireBusiness, requireUser } from '../lib/auth.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { parse, parseId } from '../lib/validate.js';
import { Booking, Service, Staff } from '../models/index.js';
import { toStaffDto } from '../services/serialize.js';

export const staffRouter = Router();
staffRouter.use(requireUser, requireBusiness);

async function assertServicesOwned(businessId: Types.ObjectId, serviceIds: string[] | undefined) {
  if (!serviceIds?.length) return;
  const count = await Service.countDocuments({ _id: { $in: serviceIds }, businessId, archived: false });
  if (count !== new Set(serviceIds).size) {
    throw badRequest('VALIDATION_ERROR', 'Some fields need attention.', [{ path: 'serviceIds', message: 'Unknown service' }]);
  }
}

staffRouter.get('/', async (req, res) => {
  const business = currentBusiness(req);
  const { page, pageSize } = parse(pageQuerySchema, req.query);
  const filter = { businessId: business._id, archived: false };
  const [total, staff] = await Promise.all([
    Staff.countDocuments(filter),
    Staff.find(filter).sort({ position: 1, _id: 1 }).skip((page - 1) * pageSize).limit(pageSize),
  ]);
  res.json({
    data: staff.map(toStaffDto),
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  });
});

staffRouter.post('/', async (req, res) => {
  const business = currentBusiness(req);
  const input = parse(staffInputSchema, req.body);
  await assertServicesOwned(business._id, input.serviceIds);
  const last = await Staff.findOne({ businessId: business._id }).sort({ position: -1 }).lean();
  const member = await Staff.create({
    ...input,
    businessId: business._id,
    position: (last?.position ?? -1) + 1,
    expiresAt: business.expiresAt,
  });
  res.status(201).json({ staff: toStaffDto(member) });
});

async function findOwned(businessId: Types.ObjectId, rawId: unknown) {
  const member = await Staff.findOne({ _id: parseId(rawId, 'Staff member'), businessId, archived: false });
  if (!member) throw notFound('NOT_FOUND', 'Staff member not found.');
  return member;
}

staffRouter.get('/:id', async (req, res) => {
  res.json({ staff: toStaffDto(await findOwned(currentBusiness(req)._id, req.params.id)) });
});

staffRouter.patch('/:id', async (req, res) => {
  const business = currentBusiness(req);
  const member = await findOwned(business._id, req.params.id);
  const input = parse(staffPatchSchema, req.body);
  await assertServicesOwned(business._id, input.serviceIds);
  member.set(input);
  await member.save();
  res.json({ staff: toStaffDto(member) });
});

staffRouter.delete('/:id', async (req, res) => {
  const business = currentBusiness(req);
  const member = await findOwned(business._id, req.params.id);
  const upcoming = await Booking.countDocuments({ staffId: member._id, status: 'confirmed', start: { $gte: new Date() } });
  if (upcoming > 0) {
    throw conflict(
      'HAS_UPCOMING_BOOKINGS',
      `${member.name} has ${upcoming} upcoming booking${upcoming === 1 ? '' : 's'}. Cancel or move them first.`,
    );
  }
  member.archived = true;
  member.active = false;
  await member.save();
  res.status(204).end();
});

staffRouter.post('/:id/time-off', async (req, res) => {
  const business = currentBusiness(req);
  const member = await findOwned(business._id, req.params.id);
  const input = parse(timeOffInputSchema, req.body);
  member.timeOff.push({
    _id: new Types.ObjectId(),
    startDate: input.startDate,
    endDate: input.endDate,
    start: localDayBounds(input.startDate, business.timezone).start,
    end: localDayBounds(input.endDate, business.timezone).end,
    reason: input.reason,
  });
  await member.save();
  res.status(201).json({ staff: toStaffDto(member) });
});

staffRouter.delete('/:id/time-off/:timeOffId', async (req, res) => {
  const business = currentBusiness(req);
  const member = await findOwned(business._id, req.params.id);
  const timeOffId = parseId(req.params.timeOffId, 'Time off');
  const before = member.timeOff.length;
  member.set('timeOff', member.timeOff.filter((t) => t._id.toString() !== timeOffId));
  if (member.timeOff.length === before) throw notFound('NOT_FOUND', 'Time off not found.');
  await member.save();
  res.json({ staff: toStaffDto(member) });
});
