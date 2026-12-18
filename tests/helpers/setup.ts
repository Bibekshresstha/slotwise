import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, inject } from 'vitest';
import { createApp } from '../../server/app.js';
import { connectDb, disconnectDb } from '../../server/db.js';

/** Each test file gets its own database on the shared in-memory replica set. */
export function useTestDb(name: string) {
  beforeAll(async () => {
    const base = inject('mongoUri');
    const url = new URL(base);
    url.pathname = `/${name}_${process.pid}`;
    await connectDb(url.toString());
  });
  afterAll(async () => {
    await mongoose.connection.db?.dropDatabase();
    await disconnectDb();
  });
}

export const app = createApp({ trustProxy: true });

let ipCounter = 0;
/** A fresh client IP, so per-IP rate limits in one test do not leak into another. */
export function nextIp(): string {
  ipCounter += 1;
  return `198.51.${Math.floor(ipCounter / 250) % 250}.${(ipCounter % 250) + 1}`;
}

export const ALL_WEEK = [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, start: '09:00', end: '17:00' }));

let ownerCounter = 0;

export async function createOwner(options: { slug?: string; timezone?: string; name?: string } = {}) {
  ownerCounter += 1;
  const agent = request.agent(app);
  const ip = nextIp();
  await agent
    .post('/api/auth/signup')
    .set('X-Forwarded-For', ip)
    .send({ name: options.name ?? `Owner ${ownerCounter}`, email: `owner${ownerCounter}-${Date.now()}@example.com`, password: 'correct horse battery' })
    .expect(201);
  const created = await agent
    .post('/api/business')
    .send({
      name: options.name ?? `Studio ${ownerCounter}`,
      slug: options.slug ?? `studio-${ownerCounter}-${Date.now().toString(36)}`,
      timezone: options.timezone ?? 'America/Los_Angeles',
      service: { name: 'Haircut', durationMinutes: 60, priceCents: 5000 },
      weeklyHours: ALL_WEEK,
    })
    .expect(201);
  const services = await agent.get('/api/services').expect(200);
  const staff = await agent.get('/api/staff').expect(200);
  return {
    agent,
    ip,
    business: created.body.business as { id: string; slug: string; timezone: string },
    service: services.body.data[0] as { id: string },
    staff: staff.body.data[0] as { id: string; name: string },
  };
}

export const customer = {
  name: 'Avery Example',
  email: 'avery@example.com',
  phone: '(503) 555-0142',
  note: 'Test booking',
};

/** Local date string `days` from today in UTC (good enough for picking test ranges). */
export function isoDateFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

/** First open slot on or after `daysAhead` days from now. */
export async function firstSlot(slug: string, serviceId: string, staffId = 'any', daysAhead = 3): Promise<string> {
  const res = await request(app)
    .get(`/api/public/${slug}/availability`)
    .query({ serviceId, staffId, from: isoDateFromNow(daysAhead), to: isoDateFromNow(daysAhead + 6) })
    .expect(200);
  const day = (res.body.days as { slots: { start: string }[] }[]).find((d) => d.slots.length > 0);
  if (!day) throw new Error('No open slot found');
  return day.slots[0]!.start;
}
