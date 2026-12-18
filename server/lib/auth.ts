import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import { SignJWT, jwtVerify } from 'jose';
import type { HydratedDocument } from 'mongoose';
import { Business, type BusinessDoc, User, type UserDoc } from '../models/index.js';
import { getConfig } from './config.js';
import { AppError, unauthorized } from './errors.js';

export const SESSION_COOKIE = 'sw_session';
const SESSION_DAYS = 7;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, getConfig().bcryptRounds);
}

// A real bcrypt hash of a random string, used so unknown emails take as long as wrong passwords.
const DUMMY_HASH = '$2b$12$hwm0tF51crDTFZV3o3WBFey2qollW4E7uc5YGN470Vt.iUdHUjnju';

export async function verifyPassword(password: string, hash: string | null): Promise<boolean> {
  const ok = await bcrypt.compare(password, hash ?? DUMMY_HASH);
  return hash !== null && ok;
}

export async function signSession(userId: string, expiresAt: Date): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(getConfig().jwtSecret);
}

export async function readSession(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, getConfig().jwtSecret, { algorithms: ['HS256'] });
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Log a user in: an httpOnly, SameSite=Lax cookie (Secure in production) holding a signed JWT. */
export async function startSession(res: Response, user: HydratedDocument<UserDoc>, now = new Date()) {
  const regularExpiry = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  const expiresAt = user.expiresAt && user.expiresAt < regularExpiry ? user.expiresAt : regularExpiry;
  const token = await signSession(user._id.toString(), expiresAt);
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: getConfig().isProduction,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export function endSession(res: Response) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: getConfig().isProduction, sameSite: 'lax', path: '/' });
}

export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
  const userId = token ? await readSession(token) : null;
  if (!userId) throw unauthorized();
  const user = await User.findById(userId);
  if (!user) {
    endSession(res);
    throw unauthorized('SESSION_EXPIRED', 'Your session has ended. Log in again.');
  }
  req.user = user;
  next();
}

/** Owner routes: the logged-in user's business, or 409 if they have not finished onboarding. */
export async function requireBusiness(req: Request, res: Response, next: NextFunction) {
  const user = req.user!;
  const business = await Business.findOne({ ownerId: user._id });
  if (!business) {
    if (user.isSandbox) {
      endSession(res);
      throw unauthorized('SANDBOX_EXPIRED', 'This demo sandbox has expired. Start a new one from the home page.');
    }
    throw new AppError(409, 'ONBOARDING_REQUIRED', 'Set up your business first.');
  }
  req.business = business;
  next();
}

export function currentBusiness(req: Request): HydratedDocument<BusinessDoc> {
  if (!req.business) throw unauthorized();
  return req.business;
}

export function currentUser(req: Request): HydratedDocument<UserDoc> {
  if (!req.user) throw unauthorized();
  return req.user;
}
