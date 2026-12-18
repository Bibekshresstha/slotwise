import type { NextFunction, Request, Response } from 'express';
import { RateLimit } from '../models/index.js';
import { isDuplicateKeyError, tooManyRequests } from './errors.js';

export interface LimitRule {
  limit: number;
  windowSeconds: number;
}

/** Limits are stored in MongoDB (fixed windows, TTL-expired), so they hold across serverless instances. */
export const LIMITS = {
  loginFailuresPerIp: { limit: 30, windowSeconds: 15 * 60 },
  loginFailuresPerEmail: { limit: 8, windowSeconds: 15 * 60 },
  signupsPerIp: { limit: 5, windowSeconds: 60 * 60 },
  sandboxesPerIp: { limit: 10, windowSeconds: 60 * 60 },
  publicBookingsPerIp: { limit: 20, windowSeconds: 60 * 60 },
} satisfies Record<string, LimitRule>;

function windowFor(rule: LimitRule, now: number) {
  const ms = rule.windowSeconds * 1000;
  const start = Math.floor(now / ms) * ms;
  return { start, end: start + ms };
}

export interface LimitState {
  count: number;
  limited: boolean;
  retryAfterSeconds: number;
}

/** Count one hit against `key` and report whether it is over the limit. */
export async function hit(name: string, key: string, rule: LimitRule, now = Date.now()): Promise<LimitState> {
  const { start, end } = windowFor(rule, now);
  const docKey = `${name}:${key}:${start}`;
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end) } };
  let doc;
  try {
    doc = await RateLimit.findOneAndUpdate({ key: docKey }, update, { upsert: true, returnDocument: 'after' });
  } catch (err) {
    // Two first hits raced on the upsert; the second one simply increments.
    if (!isDuplicateKeyError(err)) throw err;
    doc = await RateLimit.findOneAndUpdate({ key: docKey }, update, { upsert: true, returnDocument: 'after' });
  }
  const count = doc?.count ?? 1;
  return { count, limited: count > rule.limit, retryAfterSeconds: Math.ceil((end - now) / 1000) };
}

/** Read the current count without adding to it. */
export async function peek(name: string, key: string, rule: LimitRule, now = Date.now()): Promise<LimitState> {
  const { start, end } = windowFor(rule, now);
  const doc = await RateLimit.findOne({ key: `${name}:${key}:${start}` }).lean();
  const count = doc?.count ?? 0;
  return { count, limited: count >= rule.limit, retryAfterSeconds: Math.ceil((end - now) / 1000) };
}

export function clientIp(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? 'unknown';
}

/** Middleware: count every request from an IP. */
export function limitByIp(name: keyof typeof LIMITS, message: string) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const state = await hit(name, clientIp(req), LIMITS[name]);
    if (state.limited) throw tooManyRequests(state.retryAfterSeconds, message);
    next();
  };
}
