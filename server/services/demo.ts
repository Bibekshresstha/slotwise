import { Types } from 'mongoose';
import { PALETTE, SANDBOX_TTL_HOURS, SHARED_DEMO_SLUG } from '../../shared/constants.js';
import type { WeeklyInterval } from '../../shared/types.js';
import { type Interval, addDays, computeAvailability, localDayBounds, todayIn } from '../engine/slots.js';
import { isDuplicateKeyError } from '../lib/errors.js';
import { randomId } from '../lib/tokens.js';
import { Booking, type BookingDoc, Business, type BusinessDoc, Service, SlotLock, Staff, User } from '../models/index.js';
import { lockDocs } from './bookings.js';

const TZ = 'America/Los_Angeles';
const DAY_MS = 86_400_000;

const hours = (days: number[], start: string, end: string): WeeklyInterval[] => days.map((day) => ({ day, start, end }));

export const JUNIPER = {
  name: 'Juniper Hair Studio',
  timezone: TZ,
  location: 'Portland, Oregon',
  description: 'Cuts, colour and blowouts in a small, bright studio. This is a demo business.',
  bookingWindowDays: 30,
  minNoticeMinutes: 120,
  cancellationCutoffHours: 24,
  slotIntervalMinutes: 15,
  defaultWeeklyHours: hours([1, 2, 3, 4, 5], '09:00', '17:00').concat(hours([6], '09:00', '15:00')),
  services: [
    { key: 'womens', name: "Women's cut", durationMinutes: 60, priceCents: 8500, bufferAfterMinutes: 15, color: PALETTE[6].hex, description: 'Consultation, wash, cut and finish.' },
    { key: 'mens', name: "Men's cut", durationMinutes: 30, priceCents: 4500, bufferAfterMinutes: 0, color: PALETTE[5].hex, description: 'Clipper or scissor cut with a quick style.' },
    { key: 'colour', name: 'Colour', durationMinutes: 120, priceCents: 16000, bufferAfterMinutes: 15, color: PALETTE[4].hex, description: 'Single-process colour or gloss, with a blow-dry.' },
    { key: 'blowout', name: 'Blowout', durationMinutes: 45, priceCents: 5500, bufferAfterMinutes: 0, color: PALETTE[3].hex, description: 'Wash and a smooth, long-lasting blow-dry.' },
  ],
  staff: [
    {
      name: 'Maya Okafor',
      color: PALETTE[0].hex,
      services: ['womens', 'mens', 'colour', 'blowout'],
      weeklyHours: hours([1, 2, 3, 5], '09:00', '17:00').concat(hours([6], '09:00', '15:00')),
    },
    {
      name: 'Theo Lindqvist',
      color: PALETTE[1].hex,
      services: ['womens', 'mens', 'blowout'],
      weeklyHours: hours([1, 2, 3, 5], '10:00', '18:00').concat(hours([4], '12:00', '20:00')),
    },
    {
      name: 'Rosa Delgado',
      color: PALETTE[2].hex,
      services: ['womens', 'colour', 'blowout'],
      weeklyHours: hours([3, 4, 5], '09:00', '17:00').concat(hours([6, 7], '10:00', '15:00')),
    },
  ],
};

const FIRST = ['Avery', 'Jordan', 'Priya', 'Mateo', 'Hana', 'Elliot', 'Noor', 'Callum', 'Sofia', 'Kenji', 'Imani', 'Lucas', 'Freya', 'Omar', 'Talia', 'Ruben', 'Wren', 'Dev', 'Marisol', 'Felix', 'Juno', 'Anika', 'Theodora', 'Sami'];
const LAST = ['Brooks', 'Nakamura', 'Patel', 'Alvarez', 'Kim', 'Okonkwo', 'Haddad', 'Fraser', 'Moreau', 'Tanaka', 'Mensah', 'Silva', 'Lindgren', 'Farouk', 'Cohen', 'Ortega', 'Hale', 'Rao', 'Vega', 'Novak', 'Quinn', 'Berg', 'Ibarra', 'Young'];
const NOTES = ['', '', '', '', 'First visit.', 'Bringing reference photos.', 'Fragrance-free products, please.', 'Running 5 minutes late is possible.', 'Same as last time.'];

/** Small deterministic PRNG so a given seed always produces the same demo data. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface GeneratedService {
  _id: Types.ObjectId;
  key: string;
  name: string;
  durationMinutes: number;
  priceCents: number;
  bufferAfterMinutes: number;
}

interface GeneratedStaff {
  _id: Types.ObjectId;
  serviceKeys: string[];
  weeklyHours: WeeklyInterval[];
  timeOff: Interval[];
}

type GeneratedBooking = Omit<BookingDoc, 'createdAt' | 'updatedAt'>;

/**
 * About 45 bookings: roughly one a day for the past eight weeks, five today, and the next ten
 * days lightly booked. Every booking is placed through the slot engine, so none overlap.
 */
export function generateDemoBookings(options: {
  businessId: Types.ObjectId;
  services: GeneratedService[];
  staff: GeneratedStaff[];
  now: Date;
  seed: number;
  busy?: Map<string, Interval[]>;
  expiresAt: (end: Date) => Date | null;
}): GeneratedBooking[] {
  const { businessId, services, staff, now, seed } = options;
  const rand = mulberry32(seed);
  const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length)]!;
  const weights: [string, number][] = [['womens', 0.35], ['mens', 0.3], ['blowout', 0.2], ['colour', 0.15]];
  const pickService = () => {
    let r = rand();
    for (const [key, w] of weights) {
      if ((r -= w) <= 0) return services.find((s) => s.key === key)!;
    }
    return services[0]!;
  };
  const busy = new Map<string, Interval[]>(staff.map((s) => [s._id.toString(), [...(options.busy?.get(s._id.toString()) ?? [])]]));
  const today = todayIn(TZ, now);
  const bookings: GeneratedBooking[] = [];

  for (let offset = -56; offset <= 10; offset++) {
    const date = addDays(today, offset);
    const target = offset === 0 ? 5 : offset < 0 ? (rand() < 0.55 ? 1 : rand() < 0.15 ? 2 : 0) : rand() < 0.75 ? 1 : 0;
    for (let n = 0; n < target; n++) {
      const service = pickService();
      const able = staff.filter((s) => s.serviceKeys.includes(service.key));
      const [day] = computeAvailability({
        timezone: TZ,
        slotIntervalMinutes: 15,
        minNoticeMinutes: 0,
        bookingWindowDays: 400,
        from: date,
        to: date,
        now: localDayBounds(addDays(today, -60), TZ).start,
        durationMinutes: service.durationMinutes,
        bufferAfterMinutes: service.bufferAfterMinutes,
        staff: able.map((s) => ({
          id: s._id.toString(),
          weeklyHours: s.weeklyHours,
          timeOff: s.timeOff,
          busy: busy.get(s._id.toString())!,
        })),
      });
      const slots = day?.slots ?? [];
      if (slots.length === 0) continue;
      const slot = pick(slots);
      const staffId = pick(slot.staffIds);
      const start = new Date(slot.start);
      const end = new Date(start.getTime() + service.durationMinutes * 60_000);
      const blockedUntil = new Date(end.getTime() + service.bufferAfterMinutes * 60_000);
      busy.get(staffId)!.push({ start, end: blockedUntil });

      const first = pick(FIRST);
      const last = pick(LAST);
      let status: BookingDoc['status'] = 'confirmed';
      if (end <= now) {
        const r = rand();
        status = r < 0.86 ? 'completed' : r < 0.94 ? 'no_show' : 'cancelled';
      } else if (offset > 0 && rand() < 0.06) {
        status = 'cancelled';
      }
      bookings.push({
        _id: new Types.ObjectId(),
        businessId,
        serviceId: service._id,
        staffId: new Types.ObjectId(staffId),
        start,
        end,
        blockedUntil,
        status,
        serviceName: service.name,
        durationMinutes: service.durationMinutes,
        priceCents: service.priceCents,
        customer: {
          name: `${first} ${last}`,
          email: `${first}.${last}@example.com`.toLowerCase(),
          phone: `(503) 555-01${String(Math.floor(rand() * 100)).padStart(2, '0')}`,
          note: pick(NOTES),
        },
        manageTokenHash: null,
        source: 'seed',
        rescheduleCount: 0,
        cancelledAt: status === 'cancelled' ? new Date(start.getTime() - 2 * DAY_MS) : null,
        cancelledBy: status === 'cancelled' ? 'customer' : null,
        expiresAt: options.expiresAt(end),
      });
    }
  }
  return bookings.sort((a, b) => a.start.getTime() - b.start.getTime());
}

function demoTimeOff(now: Date) {
  // Theo is away for two days next week, so "Any available" and the calendar show time off.
  const today = todayIn(TZ, now);
  const startDate = addDays(today, 5);
  const endDate = addDays(today, 6);
  return [
    {
      _id: new Types.ObjectId(),
      startDate,
      endDate,
      start: localDayBounds(startDate, TZ).start,
      end: localDayBounds(endDate, TZ).end,
      reason: 'Training course',
    },
  ];
}

/** Create the Juniper Hair Studio business with its services, staff and bookings. */
export async function insertDemoBusiness(options: {
  kind: 'demo' | 'sandbox';
  slug: string;
  ownerId: Types.ObjectId | null;
  expiresAt: Date | null;
  now: Date;
  seed: number;
}) {
  const { kind, slug, ownerId, expiresAt, now, seed } = options;
  const businessId = new Types.ObjectId();
  const services = JUNIPER.services.map((s, position) => ({ ...s, _id: new Types.ObjectId(), position }));
  const timeOff = demoTimeOff(now);
  const staff = JUNIPER.staff.map((s, position) => ({
    _id: new Types.ObjectId(),
    name: s.name,
    color: s.color,
    serviceKeys: s.services,
    serviceIds: s.services.map((key) => services.find((x) => x.key === key)!._id),
    weeklyHours: s.weeklyHours,
    timeOff: position === 1 ? timeOff : [],
    position,
  }));

  const business = await Business.create({
    _id: businessId,
    ownerId,
    name: JUNIPER.name,
    slug,
    timezone: JUNIPER.timezone,
    description: JUNIPER.description,
    location: JUNIPER.location,
    bookingWindowDays: JUNIPER.bookingWindowDays,
    minNoticeMinutes: JUNIPER.minNoticeMinutes,
    cancellationCutoffHours: JUNIPER.cancellationCutoffHours,
    slotIntervalMinutes: JUNIPER.slotIntervalMinutes,
    defaultWeeklyHours: JUNIPER.defaultWeeklyHours,
    kind,
    seededAt: now,
    expiresAt,
  });

  await Service.insertMany(
    services.map((s) => ({
      _id: s._id,
      businessId,
      name: s.name,
      description: s.description,
      durationMinutes: s.durationMinutes,
      priceCents: s.priceCents,
      bufferAfterMinutes: s.bufferAfterMinutes,
      color: s.color,
      position: s.position,
      expiresAt,
    })),
  );
  await Staff.insertMany(
    staff.map((s) => ({
      _id: s._id,
      businessId,
      name: s.name,
      color: s.color,
      serviceIds: s.serviceIds,
      weeklyHours: s.weeklyHours,
      timeOff: s.timeOff,
      position: s.position,
      expiresAt,
    })),
  );
  await insertSeedBookings(business, services, staff, now, seed, new Map());
  return business;
}

async function insertSeedBookings(
  business: BusinessDoc & { _id: Types.ObjectId },
  services: GeneratedService[],
  staff: (GeneratedStaff & { _id: Types.ObjectId })[],
  now: Date,
  seed: number,
  busy: Map<string, Interval[]>,
) {
  const bookings = generateDemoBookings({
    businessId: business._id,
    services,
    staff: staff.map((s) => ({ ...s, timeOff: s.timeOff.map((t) => ({ start: t.start, end: t.end })) })) as GeneratedStaff[],
    now,
    seed,
    busy,
    expiresAt: () => (business.kind === 'sandbox' ? business.expiresAt : null),
  });
  await Booking.insertMany(bookings);
  const locks = bookings
    .filter((b) => b.status !== 'cancelled' && b.blockedUntil > now)
    .flatMap((b) => lockDocs(business, b));
  if (locks.length) await SlotLock.insertMany(locks);
  return bookings.length;
}

/** A private copy of the demo business for one visitor, deleted by TTL indexes after 24 hours. */
export async function createSandbox(now = new Date()) {
  const expiresAt = new Date(now.getTime() + SANDBOX_TTL_HOURS * 3_600_000);
  const id = randomId(5);
  const user = await User.create({
    email: `visitor-${id}@sandbox.slotwise.invalid`,
    name: 'Jordan Avery',
    passwordHash: null,
    isSandbox: true,
    expiresAt,
  });
  let business: Awaited<ReturnType<typeof insertDemoBusiness>> | undefined;
  for (let attempt = 0; attempt < 3 && !business; attempt++) {
    try {
      business = await insertDemoBusiness({
        kind: 'sandbox',
        slug: `juniper-${randomId(3)}`,
        ownerId: user._id,
        expiresAt,
        now,
        seed: Math.floor(Math.random() * 2 ** 31),
      });
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
    }
  }
  if (!business) throw new Error('Could not allocate a sandbox address.');
  return { user, business };
}

const REFRESH_AFTER_MS = 3 * DAY_MS;

/** Same seed for the whole day, so seeding twice on one day produces identical data. */
const demoSeed = (now: Date) => Math.floor(now.getTime() / DAY_MS);
let lastCheck = 0;

/**
 * The shared public demo (/b/juniper-demo) heals itself: if it is missing it is created, and
 * every few days its seeded bookings and time off are regenerated around the current date.
 * Bookings made by visitors are kept (they expire a week after the appointment).
 */
export async function ensureSharedDemo(options: { now?: Date; force?: boolean } = {}) {
  const now = options.now ?? new Date();
  if (!options.force && now.getTime() - lastCheck < 5 * 60_000) return;
  lastCheck = now.getTime();

  const existing = await Business.findOne({ slug: SHARED_DEMO_SLUG });
  if (!existing) {
    try {
      await insertDemoBusiness({ kind: 'demo', slug: SHARED_DEMO_SLUG, ownerId: null, expiresAt: null, now, seed: demoSeed(now) });
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err; // another request created it first
    }
    return;
  }
  const stale = !existing.seededAt || now.getTime() - existing.seededAt.getTime() > REFRESH_AFTER_MS;
  if (!stale && !options.force) return;

  // Claim the refresh atomically so concurrent requests do not both regenerate.
  const claimed = await Business.findOneAndUpdate(
    { _id: existing._id, seededAt: existing.seededAt },
    { $set: { seededAt: now } },
    { returnDocument: 'after' },
  );
  if (!claimed) return;

  const seeded = await Booking.find({ businessId: claimed._id, source: 'seed' }, { _id: 1 }).lean();
  await SlotLock.deleteMany({ bookingId: { $in: seeded.map((b) => b._id) } });
  await Booking.deleteMany({ businessId: claimed._id, source: 'seed' });

  const services = await Service.find({ businessId: claimed._id, archived: false });
  const staffDocs = await Staff.find({ businessId: claimed._id, archived: false }).sort({ position: 1 });
  const theo = staffDocs[1];
  if (theo) {
    theo.set('timeOff', demoTimeOff(now));
    await theo.save();
  }
  const keyOf = (name: string) => JUNIPER.services.find((s) => s.name === name)?.key ?? name;
  const remaining = await Booking.find(
    { businessId: claimed._id, status: { $ne: 'cancelled' }, blockedUntil: { $gt: new Date(now.getTime() - 60 * DAY_MS) } },
    { staffId: 1, start: 1, blockedUntil: 1 },
  ).lean();
  const busy = new Map<string, Interval[]>();
  for (const b of remaining) {
    const list = busy.get(b.staffId.toString()) ?? [];
    list.push({ start: b.start, end: b.blockedUntil });
    busy.set(b.staffId.toString(), list);
  }
  const serviceKeys = new Map(services.map((s) => [s._id.toString(), keyOf(s.name)]));
  await insertSeedBookings(
    claimed,
    services.map((s) => ({
      _id: s._id,
      key: keyOf(s.name),
      name: s.name,
      durationMinutes: s.durationMinutes,
      priceCents: s.priceCents,
      bufferAfterMinutes: s.bufferAfterMinutes,
    })),
    staffDocs.map((s) => ({
      _id: s._id,
      serviceKeys: s.serviceIds.map((id) => serviceKeys.get(id.toString()) ?? ''),
      weeklyHours: s.weeklyHours,
      timeOff: s.timeOff.map((t) => ({ start: t.start, end: t.end })),
    })),
    now,
    demoSeed(now),
    busy,
  );
}

export function resetSharedDemoCache() {
  lastCheck = 0;
}
