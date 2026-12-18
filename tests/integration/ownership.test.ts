import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app, createOwner, customer, firstSlot, nextIp, useTestDb } from '../helpers/setup.js';

useTestDb('ownership');

type Owner = Awaited<ReturnType<typeof createOwner>>;

describe('tenant isolation: business A cannot read or change business B', () => {
  let a: Owner;
  let b: Owner;
  let bBookingId: string;

  beforeAll(async () => {
    a = await createOwner({ name: 'Alpha Studio' });
    b = await createOwner({ name: 'Bravo Studio' });
    const start = await firstSlot(b.business.slug, b.service.id, b.staff.id);
    const res = await request(app)
      .post(`/api/public/${b.business.slug}/bookings`)
      .set('X-Forwarded-For', nextIp())
      .send({ serviceId: b.service.id, staffId: b.staff.id, start, customer })
      .expect(201);
    bBookingId = res.body.booking.id;
  });

  it("lists only the caller's own records", async () => {
    const [bookings, services, staff] = await Promise.all([
      a.agent.get('/api/bookings').expect(200),
      a.agent.get('/api/services').expect(200),
      a.agent.get('/api/staff').expect(200),
    ]);
    expect(bookings.body.data).toEqual([]);
    expect(services.body.data.map((s: { id: string }) => s.id)).toEqual([a.service.id]);
    expect(staff.body.data.map((s: { id: string }) => s.id)).toEqual([a.staff.id]);
  });

  it("returns 404 (not 403) for another business's booking, service and staff", async () => {
    await a.agent.get(`/api/bookings/${bBookingId}`).expect(404);
    await a.agent.patch(`/api/bookings/${bBookingId}`).send({ status: 'cancelled' }).expect(404);
    await a.agent.get(`/api/services/${b.service.id}`).expect(404);
    await a.agent.patch(`/api/services/${b.service.id}`).send({ name: 'Hijacked' }).expect(404);
    await a.agent.delete(`/api/services/${b.service.id}`).expect(404);
    await a.agent.get(`/api/staff/${b.staff.id}`).expect(404);
    await a.agent.patch(`/api/staff/${b.staff.id}`).send({ name: 'Hijacked' }).expect(404);
    await a.agent.post(`/api/staff/${b.staff.id}/time-off`).send({ startDate: '2030-01-01', endDate: '2030-01-02' }).expect(404);
    await a.agent.delete(`/api/staff/${b.staff.id}`).expect(404);
  });

  it("cannot attach another business's service to its own staff", async () => {
    const res = await a.agent.patch(`/api/staff/${a.staff.id}`).send({ serviceIds: [b.service.id] }).expect(400);
    expect(res.body.error.details[0].path).toBe('serviceIds');
  });

  it("leaves business B's data untouched", async () => {
    const booking = await b.agent.get(`/api/bookings/${bBookingId}`).expect(200);
    expect(booking.body.booking.status).toBe('confirmed');
    const service = await b.agent.get(`/api/services/${b.service.id}`).expect(200);
    expect(service.body.service.name).toBe('Haircut');
    const staff = await b.agent.get(`/api/staff/${b.staff.id}`).expect(200);
    expect(staff.body.staff.timeOff).toEqual([]);
  });

  it('treats malformed ids as not found', async () => {
    await a.agent.get('/api/bookings/not-an-id').expect(404);
  });

  it('cannot take another business slug', async () => {
    const res = await a.agent.patch('/api/business').send({ slug: b.business.slug }).expect(409);
    expect(res.body.error.code).toBe('SLUG_TAKEN');
  });
});
