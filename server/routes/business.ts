import { Router } from 'express';
import { z } from 'zod';
import { PALETTE } from '../../shared/constants.js';
import { businessPatchSchema, onboardingSchema, slugSchema } from '../../shared/schemas.js';
import { localDayBounds } from '../engine/slots.js';
import { currentBusiness, currentUser, requireBusiness, requireUser } from '../lib/auth.js';
import { conflict, isDuplicateKeyError } from '../lib/errors.js';
import { parse } from '../lib/validate.js';
import { Business, Service, Staff } from '../models/index.js';
import { toBusinessDto } from '../services/serialize.js';

export const businessRouter = Router();

const SLUG_TAKEN = 'That booking page address is taken. Try another.';

/** Onboarding: create the business, its first service and the owner as the first staff member. */
businessRouter.post('/', requireUser, async (req, res) => {
  const user = currentUser(req);
  const input = parse(onboardingSchema, req.body);
  if (await Business.exists({ ownerId: user._id })) throw conflict('ALREADY_ONBOARDED', 'Your business is already set up.');
  if (await Business.exists({ slug: input.slug })) throw conflict('SLUG_TAKEN', SLUG_TAKEN);
  let business;
  try {
    business = await Business.create({
      ownerId: user._id,
      name: input.name,
      slug: input.slug,
      timezone: input.timezone,
      defaultWeeklyHours: input.weeklyHours,
      kind: 'standard',
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) throw conflict('SLUG_TAKEN', SLUG_TAKEN);
    throw err;
  }
  const service = await Service.create({
    businessId: business._id,
    name: input.service.name,
    durationMinutes: input.service.durationMinutes,
    priceCents: input.service.priceCents,
    color: PALETTE[6].hex,
  });
  await Staff.create({
    businessId: business._id,
    name: user.name,
    color: PALETTE[0].hex,
    serviceIds: [service._id],
    weeklyHours: input.weeklyHours,
  });
  res.status(201).json({ business: toBusinessDto(business) });
});

businessRouter.get('/slug-availability', requireUser, async (req, res) => {
  const raw = z.string().max(80).catch('').parse(req.query.slug);
  const result = slugSchema.safeParse(raw);
  if (!result.success) {
    res.json({ slug: raw, available: false, reason: result.error.issues[0]?.message ?? 'Invalid address' });
    return;
  }
  const existing = await Business.findOne({ slug: result.data }, { ownerId: 1 }).lean();
  const mine = existing?.ownerId?.equals(currentUser(req)._id) ?? false;
  res.json({ slug: result.data, available: !existing || mine, reason: existing && !mine ? SLUG_TAKEN : null });
});

businessRouter.get('/', requireUser, requireBusiness, (req, res) => {
  res.json({ business: toBusinessDto(currentBusiness(req)) });
});

businessRouter.patch('/', requireUser, requireBusiness, async (req, res) => {
  const business = currentBusiness(req);
  const input = parse(businessPatchSchema, req.body);
  const timezoneChanged = input.timezone !== undefined && input.timezone !== business.timezone;
  business.set(input);
  try {
    await business.save();
  } catch (err) {
    if (isDuplicateKeyError(err)) throw conflict('SLUG_TAKEN', SLUG_TAKEN);
    throw err;
  }
  if (timezoneChanged) {
    // Time off is entered as local dates; re-anchor it to the new time zone.
    const staff = await Staff.find({ businessId: business._id, 'timeOff.0': { $exists: true } });
    for (const member of staff) {
      for (const t of member.timeOff) {
        t.start = localDayBounds(t.startDate, business.timezone).start;
        t.end = localDayBounds(t.endDate, business.timezone).end;
      }
      await member.save();
    }
  }
  res.json({ business: toBusinessDto(business) });
});
