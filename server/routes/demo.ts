import { Router } from 'express';
import { startSession } from '../lib/auth.js';
import { limitByIp } from '../lib/rate-limit.js';
import { createSandbox } from '../services/demo.js';
import { toBusinessDto, toUserDto } from '../services/serialize.js';

export const demoRouter = Router();

/** "Try the live demo": a private copy of Juniper Hair Studio, logged in, gone in 24 hours. */
demoRouter.post(
  '/sandbox',
  limitByIp('sandboxesPerIp', 'You have started a lot of demos from this network. Try again in an hour.'),
  async (_req, res) => {
    const { user, business } = await createSandbox();
    await startSession(res, user);
    res.status(201).json({ user: toUserDto(user), business: toBusinessDto(business) });
  },
);
