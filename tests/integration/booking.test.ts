import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { SlotLock } from '../../server/models/index.js';
import { app, createOwner, customer, firstSlot, isoDateFromNow, nextIp, useTestDb } from '../helpers/setup.js';

useTestDb('booking');

const book = (slug: string, body: object, ip = nextIp()) =>
  request(app).post(`/api/public/${slug}/bookings`).set('X-Forwarded-For', ip).send(body);

describe('public booking flow', () => {
  it('shows the public page without private fields', async () => {
    const { business } = await createOwner();
    const res = await request(app).get(`/api/public/${business.slug}`).expect(200);
    expect(res.body.business).toMatchObject({ slug: business.slug, timezone: 'America/Los_Angeles' });
    expect(res.body.business).not.toHaveProperty('ownerId');
    expect(res.body.services).toHaveLength(1);
    expect(res.body.staff).toHaveLength(1);
    await request(app).get('/api/public/no-such-business').expect(404);
  });

  it('books a slot, returns a manage token, and removes the slot from availability', async () => {
    const { business, service, staff } = await createOwner();
    const start = await firstSlot(business.slug, service.id, staff.id);
    const res = await book(business.slug, { serviceId: service.id, staffId: staff.id, start, customer }).expect(201);
    expect(res.body.booking).toMatchObject({ start, status: 'confirmed', staffName: staff.name, serviceName: 'Haircut' });
    expect(res.body.manageToken).toMatch(/^[A-Za-z0-9_-]{40,}$/);

    const date = start.slice(0, 10);
    const avail = await request(app)
      .get(`/api/public/${business.slug}/availability`)
      .query({ serviceId: service.id, staffId: staff.id, from: isoDateFromNow(2), to: isoDateFromNow(12) })
      .expect(200);
    const starts = avail.body.days.flatMap((d: { slots: { start: string }[] }) => d.slots.map((s) => s.start));
    expect(starts).not.toContain(start);
    expect(date).toBeTruthy();

    // A second booking for the same time is refused.
    const again = await book(business.slug, { serviceId: service.id, staffId: staff.id, start, customer }).expect(409);
    expect(again.body.error.code).toBe('SLOT_UNAVAILABLE');
  });

  it('resolves "Any available" to a real staff member', async () => {
    const { business, service, staff } = await createOwner();
    const start = await firstSlot(business.slug, service.id, 'any');
    const res = await book(business.slug, { serviceId: service.id, staffId: 'any', start, customer }).expect(201);
    expect(res.body.booking.staffName).toBe(staff.name);
  });

  it('refuses times inside the minimum notice and outside opening hours', async () => {
    const { business, service, staff } = await createOwner();
    const soon = new Date(Math.ceil((Date.now() + 30 * 60_000) / 900_000) * 900_000).toISOString();
    const res = await book(business.slug, { serviceId: service.id, staffId: staff.id, start: soon, customer }).expect(409);
    expect(res.body.error.code).toBe('SLOT_UNAVAILABLE');
    const offGrid = new Date(new Date(await firstSlot(business.slug, service.id)).getTime() + 7 * 60_000).toISOString();
    await book(business.slug, { serviceId: service.id, staffId: staff.id, start: offGrid, customer }).expect(409);
  });

  it('validates the customer details', async () => {
    const { business, service, staff } = await createOwner();
    const start = await firstSlot(business.slug, service.id, staff.id);
    const res = await book(business.slug, { serviceId: service.id, staffId: staff.id, start, customer: { ...customer, email: 'nope' } }).expect(400);
    expect(res.body.error.details).toEqual([{ path: 'customer.email', message: 'Enter a valid email address' }]);
  });

  it('respects staff time off', async () => {
    const { agent, business, service, staff } = await createOwner();
    const day = isoDateFromNow(4);
    await agent.post(`/api/staff/${staff.id}/time-off`).send({ startDate: day, endDate: day, reason: 'Holiday' }).expect(201);
    const res = await request(app)
      .get(`/api/public/${business.slug}/availability`)
      .query({ serviceId: service.id, staffId: staff.id, from: day, to: day })
      .expect(200);
    expect(res.body.days[0].slots).toEqual([]);
  });
});

describe('manage link', () => {
  it('shows the booking, serves an .ics file, cancels and frees the time', async () => {
    const { business, service, staff } = await createOwner();
    const start = await firstSlot(business.slug, service.id, staff.id, 3);
    const created = await book(business.slug, { serviceId: service.id, staffId: staff.id, start, customer }).expect(201);
    const token = created.body.manageToken as string;
    const bookingId = created.body.booking.id as string;
    expect(await SlotLock.countDocuments({ bookingId })).toBe(12); // 60 minutes / 5

    const view = await request(app).get(`/api/manage/${token}`).expect(200);
    expect(view.body).toMatchObject({ canChange: true, business: { slug: business.slug }, booking: { id: bookingId } });

    const ics = await request(app).get(`/api/manage/${token}/calendar.ics`).expect(200);
    expect(ics.headers['content-type']).toMatch(/text\/calendar/);
    expect(ics.text).toContain('BEGIN:VEVENT');

    const cancelled = await request(app).post(`/api/manage/${token}/cancel`).expect(200);
    expect(cancelled.body.booking.status).toBe('cancelled');
    expect(await SlotLock.countDocuments({ bookingId })).toBe(0);
    await book(business.slug, { serviceId: service.id, staffId: staff.id, start, customer }).expect(201);
    await request(app).post(`/api/manage/${token}/cancel`).expect(409);
  });

  it('reschedules to another open time and moves the locks', async () => {
    const { business, service, staff } = await createOwner();
    const start = await firstSlot(business.slug, service.id, staff.id, 3);
    const created = await book(business.slug, { serviceId: service.id, staffId: staff.id, start, customer }).expect(201);
    const token = created.body.manageToken as string;
    const later = new Date(new Date(start).getTime() + 30 * 60_000).toISOString(); // overlaps the current booking
    const moved = await request(app).post(`/api/manage/${token}/reschedule`).send({ start: later }).expect(200);
    expect(moved.body.booking.start).toBe(later);
    const units = await SlotLock.find({ bookingId: created.body.booking.id }).sort({ unit: 1 }).lean();
    expect(units[0]!.unit).toBe(new Date(later).getTime() / 300_000);
  });

  it('closes online changes inside the cancellation cut-off', async () => {
    const { agent, business, service, staff } = await createOwner();
    await agent.patch('/api/business').send({ cancellationCutoffHours: 168 }).expect(200);
    const start = await firstSlot(business.slug, service.id, staff.id, 2);
    const created = await book(business.slug, { serviceId: service.id, staffId: staff.id, start, customer }).expect(201);
    const view = await request(app).get(`/api/manage/${created.body.manageToken}`).expect(200);
    expect(view.body.canChange).toBe(false);
    const res = await request(app).post(`/api/manage/${created.body.manageToken}/cancel`).expect(409);
    expect(res.body.error.code).toBe('CHANGE_WINDOW_CLOSED');
  });

  it('returns 404 for unknown tokens', async () => {
    await request(app).get('/api/manage/not-a-real-token-but-long-enough').expect(404);
  });
});

describe('owner booking management', () => {
  it('lists, filters, searches and paginates bookings', async () => {
    const { agent, business, service, staff } = await createOwner();
    const res = await request(app)
      .get(`/api/public/${business.slug}/availability`)
      .query({ serviceId: service.id, staffId: staff.id, from: isoDateFromNow(3), to: isoDateFromNow(3) })
      .expect(200);
    const starts = (res.body.days[0].slots as { start: string }[]).filter((_, i) => i % 4 === 0).slice(0, 5).map((s) => s.start);
    for (const [i, start] of starts.entries()) {
      await book(business.slug, { serviceId: service.id, staffId: staff.id, start, customer: { ...customer, name: `Guest ${i}`, email: `guest${i}@example.com` } }).expect(201);
    }
    const page1 = await agent.get('/api/bookings').query({ pageSize: 2, page: 1, sort: 'start' }).expect(200);
    expect(page1.body.pagination).toEqual({ page: 1, pageSize: 2, total: 5, totalPages: 3 });
    expect(page1.body.data[0].start <= page1.body.data[1].start).toBe(true);
    const search = await agent.get('/api/bookings').query({ q: 'guest3@' }).expect(200);
    expect(search.body.data.map((b: { customer: { name: string } }) => b.customer.name)).toEqual(['Guest 3']);
    const upcoming = await agent.get('/api/bookings').query({ status: 'upcoming', staffId: staff.id }).expect(200);
    expect(upcoming.body.pagination.total).toBe(5);
  });

  it('cancels from the dashboard and refuses impossible status changes', async () => {
    const { agent, business, service, staff } = await createOwner();
    const start = await firstSlot(business.slug, service.id, staff.id);
    const created = await book(business.slug, { serviceId: service.id, staffId: staff.id, start, customer }).expect(201);
    const id = created.body.booking.id as string;
    const early = await agent.patch(`/api/bookings/${id}`).send({ status: 'completed' }).expect(409);
    expect(early.body.error.code).toBe('TOO_EARLY');
    const cancelled = await agent.patch(`/api/bookings/${id}`).send({ status: 'cancelled' }).expect(200);
    expect(cancelled.body.booking).toMatchObject({ status: 'cancelled', cancelledBy: 'owner' });
    await agent.patch(`/api/bookings/${id}`).send({ status: 'no_show' }).expect(409);
    await agent.patch(`/api/bookings/${id}`).send({ status: 'teleported' }).expect(400);
  });
});
