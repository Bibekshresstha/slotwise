import { Router } from 'express';
import { loginSchema, signupSchema } from '../../shared/schemas.js';
import { endSession, hashPassword, requireUser, startSession, verifyPassword } from '../lib/auth.js';
import { AppError, conflict, isDuplicateKeyError, tooManyRequests, unauthorized } from '../lib/errors.js';
import { LIMITS, clientIp, hit, limitByIp, peek } from '../lib/rate-limit.js';
import { parse } from '../lib/validate.js';
import { Business, User } from '../models/index.js';
import { toBusinessDto, toUserDto } from '../services/serialize.js';

export const authRouter = Router();

authRouter.post('/signup', limitByIp('signupsPerIp', 'Too many sign-ups from this network. Try again in an hour.'), async (req, res) => {
  const input = parse(signupSchema, req.body);
  if (await User.exists({ email: input.email })) {
    throw conflict('EMAIL_TAKEN', 'An account with this email already exists. Log in instead.');
  }
  let user;
  try {
    user = await User.create({ name: input.name, email: input.email, passwordHash: await hashPassword(input.password) });
  } catch (err) {
    if (isDuplicateKeyError(err)) throw conflict('EMAIL_TAKEN', 'An account with this email already exists. Log in instead.');
    throw err;
  }
  await startSession(res, user);
  res.status(201).json({ user: toUserDto(user), business: null });
});

authRouter.post('/login', async (req, res) => {
  const input = parse(loginSchema, req.body);
  const ip = clientIp(req);
  const [byIp, byEmail] = await Promise.all([
    peek('loginFailuresPerIp', ip, LIMITS.loginFailuresPerIp),
    peek('loginFailuresPerEmail', input.email, LIMITS.loginFailuresPerEmail),
  ]);
  if (byIp.limited || byEmail.limited) {
    throw tooManyRequests(
      Math.max(byIp.limited ? byIp.retryAfterSeconds : 0, byEmail.limited ? byEmail.retryAfterSeconds : 0),
      'Too many failed attempts. Wait a few minutes and try again.',
    );
  }
  const user = await User.findOne({ email: input.email, isSandbox: false });
  const ok = await verifyPassword(input.password, user?.passwordHash ?? null);
  if (!user || !ok) {
    await Promise.all([
      hit('loginFailuresPerIp', ip, LIMITS.loginFailuresPerIp),
      hit('loginFailuresPerEmail', input.email, LIMITS.loginFailuresPerEmail),
    ]);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }
  await startSession(res, user);
  const business = await Business.findOne({ ownerId: user._id });
  res.json({ user: toUserDto(user), business: business ? toBusinessDto(business) : null });
});

authRouter.post('/logout', (_req, res) => {
  endSession(res);
  res.status(204).end();
});

authRouter.get('/me', requireUser, async (req, res) => {
  const user = req.user;
  if (!user) throw unauthorized();
  const business = await Business.findOne({ ownerId: user._id });
  res.json({ user: toUserDto(user), business: business ? toBusinessDto(business) : null });
});
