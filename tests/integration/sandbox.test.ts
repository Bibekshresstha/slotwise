import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { SHARED_DEMO_SLUG } from '../../shared/constants.js';
import { Booking, Business, Service, SlotLock, Staff, User } from '../../server/models/index.js';
import { ensureSharedDemo, resetSharedDemoCache } from '../../server/services/demo.js';
import { app, nextIp, useTestDb } from '../helpers/setup.js';

useTestDb('sandbox');

describe('sandbox demo', () => {
  it('creates a private, logged-in copy of the demo business', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/demo/sandbox').set('X-Forwarded-For', nextIp()).expect(201);
    expect(res.body.user.isSandbox).toBe(true);
    expect(res.body.business).toMatchObject({ name: 'Juniper Hair Studio', kind: 'sandbox', timezone: 'America/Los_Angeles' });
    expect(res.body.business.slug).toMatch(/^juniper-[a-f0-9]{6}$/);

    const services = await agent.get('/api/services').expect(200);
    expect(services.body.data.map((s: { name: string; durationMinutes: number; priceCents: number }) => [s.name, s.durationMinutes, s.priceCents])).toEqual([
      ["Women's cut", 60, 8500],
      ["Men's cut", 30, 4500],
      ['Colour', 120, 16000],
      ['Blowout', 45, 5500],
    ]);
    const staff = await agent.get('/api/staff').expect(200);
    expect(staff.body.data).toHaveLength(3);

    const bookings = await agent.get('/api/bookings').query({ pageSize: 100 }).expect(200);
    expect(bookings.body.pagination.total).toBeGreaterThanOrEqual(30);
    expect(bookings.body.pagination.total).toBeLessThanOrEqual(60);

    const summary = await agent.get('/api/dashboard/summary').expect(200);
    expect(summary.body.weekly).toHaveLength(8);
    expect(summary.body.weekly.reduce((n: number, w: { count: number }) => n + w.count, 0)).toBeGreaterThan(20);
    expect(summary.body.today.bookings.length).toBeGreaterThan(0);
  });

  it('puts an expiresAt on every sandbox document, with TTL indexes on every collection', async () => {
    const before = Date.now();
    const agent = request.agent(app);
    const res = await agent.post('/api/demo/sandbox').set('X-Forwarded-For', nextIp()).expect(201);
    const business = await Business.findOne({ slug: res.body.business.slug }).lean();
    const expiresAt = business!.expiresAt!.getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + 24 * 3_600_000 - 1000);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 24 * 3_600_000 + 1000);

    const id = business!._id;
    const docs = [
      ...(await User.find({ _id: business!.ownerId }).lean()),
      ...(await Service.find({ businessId: id }).lean()),
      ...(await Staff.find({ businessId: id }).lean()),
      ...(await Booking.find({ businessId: id }).lean()),
      ...(await SlotLock.find({ businessId: id }).lean()),
    ];
    expect(docs.length).toBeGreaterThan(40);
    for (const doc of docs) {
      expect(doc.expiresAt).toBeInstanceOf(Date);
      expect(doc.expiresAt!.getTime()).toBeLessThanOrEqual(expiresAt);
    }

    for (const name of ['users', 'businesses', 'services', 'staffs', 'bookings', 'slotlocks', 'ratelimits']) {
      const indexes = await mongoose.connection.db!.collection(name).indexes();
      const ttl = indexes.find((i) => i.key.expiresAt === 1);
      expect(ttl, `${name} has a TTL index`).toBeDefined();
      expect(ttl!.expireAfterSeconds).toBe(0);
    }
  });

  it('keeps sandboxes apart', async () => {
    const one = request.agent(app);
    const two = request.agent(app);
    await one.post('/api/demo/sandbox').set('X-Forwarded-For', nextIp()).expect(201);
    await two.post('/api/demo/sandbox').set('X-Forwarded-For', nextIp()).expect(201);
    const service = (await one.get('/api/services').expect(200)).body.data[0];
    await one.patch(`/api/services/${service.id}`).send({ name: 'Renamed in sandbox one' }).expect(200);
    const other = (await two.get('/api/services').expect(200)).body.data[0];
    expect(other.name).toBe("Women's cut");
    await two.get(`/api/services/${service.id}`).expect(404);
  });

  it('rate-limits sandbox creation per IP (10 an hour)', async () => {
    const ip = nextIp();
    for (let i = 0; i < 10; i++) await request(app).post('/api/demo/sandbox').set('X-Forwarded-For', ip).expect(201);
    const res = await request(app).post('/api/demo/sandbox').set('X-Forwarded-For', ip).expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('treats an expired sandbox session as signed out', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/demo/sandbox').set('X-Forwarded-For', nextIp()).expect(201);
    await Business.deleteOne({ slug: res.body.business.slug }); // what the TTL monitor does
    const after = await agent.get('/api/dashboard/summary').expect(401);
    expect(after.body.error.code).toBe('SANDBOX_EXPIRED');
  });
});

describe('shared demo business', () => {
  it('heals itself when missing and stays idempotent', async () => {
    await Business.deleteMany({ slug: SHARED_DEMO_SLUG });
    resetSharedDemoCache();
    const res = await request(app).get(`/api/public/${SHARED_DEMO_SLUG}`).expect(200);
    expect(res.body.business).toMatchObject({ name: 'Juniper Hair Studio', kind: 'demo' });
    expect(res.body.staff).toHaveLength(3);

    const business = await Business.findOne({ slug: SHARED_DEMO_SLUG }).lean();
    const counts = [];
    for (let i = 0; i < 2; i++) {
      await ensureSharedDemo({ force: true });
      counts.push([
        await Business.countDocuments({ slug: SHARED_DEMO_SLUG }),
        await Service.countDocuments({ businessId: business!._id }),
        await Booking.countDocuments({ businessId: business!._id, source: 'seed' }),
        await SlotLock.countDocuments({ businessId: business!._id }),
      ]);
    }
    expect(counts[0]).toEqual(counts[1]); // seeding twice on the same day changes nothing
    expect(counts[0]!.slice(0, 2)).toEqual([1, 4]);
    const seeded = counts[0]![2]!;
    expect(seeded).toBeGreaterThan(30);
    expect(seeded).toBeLessThan(60);
    expect(business!.expiresAt).toBeNull();
  });
});
