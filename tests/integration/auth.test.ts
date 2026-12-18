import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app, nextIp, useTestDb } from '../helpers/setup.js';

useTestDb('auth');

const password = 'correct horse battery';

describe('auth', () => {
  it('signs up, sets a hardened session cookie and returns the user', async () => {
    const agent = request.agent(app);
    const res = await agent
      .post('/api/auth/signup')
      .set('X-Forwarded-For', nextIp())
      .send({ name: 'Sam Rivera', email: 'Sam@Example.com', password })
      .expect(201);
    expect(res.body).toEqual({
      user: { id: expect.any(String), name: 'Sam Rivera', email: 'sam@example.com', isSandbox: false },
      business: null,
    });
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/sw_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(res.body.user).not.toHaveProperty('passwordHash');

    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user.email).toBe('sam@example.com');
  });

  it('rejects a duplicate email with 409', async () => {
    const body = { name: 'Dup', email: 'dup@example.com', password };
    await request(app).post('/api/auth/signup').set('X-Forwarded-For', nextIp()).send(body).expect(201);
    const res = await request(app).post('/api/auth/signup').set('X-Forwarded-For', nextIp()).send(body).expect(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('returns field-level validation errors in the standard shape', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .set('X-Forwarded-For', nextIp())
      .send({ name: '', email: 'not-an-email', password: 'short' })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(['email', 'name', 'password']);
  });

  it('logs in with the right password and out again', async () => {
    await request(app).post('/api/auth/signup').set('X-Forwarded-For', nextIp()).send({ name: 'Lee', email: 'lee@example.com', password });
    const agent = request.agent(app);
    await agent.post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ email: 'LEE@example.com', password }).expect(200);
    await agent.get('/api/auth/me').expect(200);
    await agent.post('/api/auth/logout').expect(204);
    const after = await agent.get('/api/auth/me').expect(401);
    expect(after.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const wrong = await request(app).post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ email: 'lee@example.com', password: 'nope nope nope' }).expect(401);
    const unknown = await request(app).post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ email: 'ghost@example.com', password: 'nope nope nope' }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rate-limits repeated failed logins for one email (stored in MongoDB)', async () => {
    await request(app).post('/api/auth/signup').set('X-Forwarded-For', nextIp()).send({ name: 'Kai', email: 'kai@example.com', password });
    for (let i = 0; i < 8; i++) {
      await request(app).post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ email: 'kai@example.com', password: 'wrong password' }).expect(401);
    }
    const blocked = await request(app).post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ email: 'kai@example.com', password }).expect(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('rate-limits sign-ups per IP', async () => {
    const ip = nextIp();
    for (let i = 0; i < 5; i++) {
      await request(app).post('/api/auth/signup').set('X-Forwarded-For', ip).send({ name: 'Bulk', email: `bulk${i}@example.com`, password }).expect(201);
    }
    await request(app).post('/api/auth/signup').set('X-Forwarded-For', ip).send({ name: 'Bulk', email: 'bulk6@example.com', password }).expect(429);
  });

  it('rejects owner routes without a session', async () => {
    for (const path of ['/api/business', '/api/services', '/api/staff', '/api/bookings', '/api/dashboard/summary']) {
      const res = await request(app).get(path).expect(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('rejects a forged session cookie', async () => {
    await request(app).get('/api/auth/me').set('Cookie', 'sw_session=eyJhbGciOiJIUzI1NiJ9.e30.forged').expect(401);
  });
});

describe('API conventions', () => {
  it('returns JSON errors for unknown routes and malformed JSON', async () => {
    const missing = await request(app).get('/api/nope').expect(404);
    expect(missing.body).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } });
    const bad = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":').expect(400);
    expect(bad.body.error.code).toBe('INVALID_JSON');
  });

  it('blocks cross-site writes by Origin', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'lee@example.com', password })
      .expect(403);
    expect(res.body.error.code).toBe('BAD_ORIGIN');
  });

  it('sends security headers and no-store on API responses', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
