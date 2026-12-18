import { Router } from 'express';
import type { Types } from 'mongoose';
import { pageQuerySchema, serviceInputSchema, servicePatchSchema } from '../../shared/schemas.js';
import { currentBusiness, requireBusiness, requireUser } from '../lib/auth.js';
import { notFound } from '../lib/errors.js';
import { parse, parseId } from '../lib/validate.js';
import { Service, Staff } from '../models/index.js';
import { toServiceDto } from '../services/serialize.js';

export const servicesRouter = Router();
servicesRouter.use(requireUser, requireBusiness);

servicesRouter.get('/', async (req, res) => {
  const business = currentBusiness(req);
  const { page, pageSize } = parse(pageQuerySchema, req.query);
  const filter = { businessId: business._id, archived: false };
  const [total, services] = await Promise.all([
    Service.countDocuments(filter),
    Service.find(filter).sort({ position: 1, _id: 1 }).skip((page - 1) * pageSize).limit(pageSize),
  ]);
  res.json({
    data: services.map(toServiceDto),
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  });
});

servicesRouter.post('/', async (req, res) => {
  const business = currentBusiness(req);
  const input = parse(serviceInputSchema, req.body);
  const last = await Service.findOne({ businessId: business._id }).sort({ position: -1 }).lean();
  const service = await Service.create({
    ...input,
    businessId: business._id,
    position: (last?.position ?? -1) + 1,
    expiresAt: business.expiresAt,
  });
  // New services are offered by everyone by default, which is what a small team expects.
  await Staff.updateMany({ businessId: business._id, archived: false }, { $addToSet: { serviceIds: service._id } });
  res.status(201).json({ service: toServiceDto(service) });
});

async function findOwned(businessId: Types.ObjectId, rawId: unknown) {
  const service = await Service.findOne({ _id: parseId(rawId, 'Service'), businessId, archived: false });
  if (!service) throw notFound('NOT_FOUND', 'Service not found.');
  return service;
}

servicesRouter.get('/:id', async (req, res) => {
  const service = await findOwned(currentBusiness(req)._id, req.params.id);
  res.json({ service: toServiceDto(service) });
});

servicesRouter.patch('/:id', async (req, res) => {
  const service = await findOwned(currentBusiness(req)._id, req.params.id);
  service.set(parse(servicePatchSchema, req.body));
  await service.save();
  res.json({ service: toServiceDto(service) });
});

/** Archive rather than delete: past bookings keep a snapshot, and the service leaves the booking page. */
servicesRouter.delete('/:id', async (req, res) => {
  const service = await findOwned(currentBusiness(req)._id, req.params.id);
  service.archived = true;
  service.active = false;
  await service.save();
  await Staff.updateMany({ businessId: service.businessId }, { $pull: { serviceIds: service._id } });
  res.status(204).end();
});
