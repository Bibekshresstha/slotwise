import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Booking, SlotLock } from '../../server/models/index.js';
import { app, createOwner, customer, firstSlot, nextIp, useTestDb } from '../helpers/setup.js';

useTestDb('concurrency');

const N = 12;

describe('no double booking under concurrency', () => {
  it(`${N} parallel requests for the same staff and slot: exactly one 201, the rest 409`, async () => {
    const { business, service, staff } = await createOwner();
    const start = await firstSlot(business.slug, service.id, staff.id);
    const responses = await Promise.all(
      Array.from({ length: N }, (_, i) =>
        request(app)
          .post(`/api/public/${business.slug}/bookings`)
          .set('X-Forwarded-For', nextIp())
          .send({ serviceId: service.id, staffId: staff.id, start, customer: { ...customer, name: `Racer ${i}` } }),
      ),
    );
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(N - 1);
    for (const r of responses.filter((x) => x.status === 409)) {
      expect(['SLOT_TAKEN', 'SLOT_UNAVAILABLE']).toContain(r.body.error.code);
    }
    expect(await Booking.countDocuments({ businessId: business.id, start: new Date(start) })).toBe(1);
    expect(await SlotLock.countDocuments({ staffId: staff.id })).toBe(12);
  });

  it('also holds for overlapping (not identical) times', async () => {
    const { business, service, staff } = await createOwner();
    const start = new Date(await firstSlot(business.slug, service.id, staff.id));
    const offsets = [0, 15, 30, 45, 0, 15, 30, 45];
    const responses = await Promise.all(
      offsets.map((m) =>
        request(app)
          .post(`/api/public/${business.slug}/bookings`)
          .set('X-Forwarded-For', nextIp())
          .send({ serviceId: service.id, staffId: staff.id, start: new Date(start.getTime() + m * 60_000).toISOString(), customer }),
      ),
    );
    expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
    const units = await SlotLock.find({ staffId: staff.id }).lean();
    expect(new Set(units.map((u) => u.unit)).size).toBe(units.length);
  });

  it('"Any available" with two people: exactly two bookings win, one per person', async () => {
    const owner = await createOwner();
    const second = await owner.agent
      .post('/api/staff')
      .send({ name: 'Second Stylist', color: '#eb6834', serviceIds: [owner.service.id], weeklyHours: [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, start: '09:00', end: '17:00' })) })
      .expect(201);
    const start = await firstSlot(owner.business.slug, owner.service.id, 'any');
    const responses = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app)
          .post(`/api/public/${owner.business.slug}/bookings`)
          .set('X-Forwarded-For', nextIp())
          .send({ serviceId: owner.service.id, staffId: 'any', start, customer }),
      ),
    );
    const winners = responses.filter((r) => r.status === 201);
    expect(winners).toHaveLength(2);
    expect(new Set(winners.map((w) => w.body.booking.staffName))).toEqual(new Set([owner.staff.name, second.body.staff.name]));
    expect(responses.filter((r) => r.status === 409)).toHaveLength(6);
  });
});
