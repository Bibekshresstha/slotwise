import cookieParser from 'cookie-parser';
import express, { type ErrorRequestHandler, type NextFunction, type Request, type Response, Router } from 'express';
import helmet from 'helmet';
import { connectDb } from './db.js';
import { ConfigError } from './lib/config.js';
import { AppError, forbidden, notFound } from './lib/errors.js';
import { authRouter } from './routes/auth.js';
import { bookingsRouter, dashboardRouter } from './routes/bookings.js';
import { businessRouter } from './routes/business.js';
import { demoRouter } from './routes/demo.js';
import { manageRouter, publicRouter } from './routes/public.js';
import { servicesRouter } from './routes/services.js';
import { staffRouter } from './routes/staff.js';

export interface AppOptions {
  /** Trust X-Forwarded-For for client IPs (rate limits). On by default on Vercel. */
  trustProxy?: boolean;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence in depth: the session cookie is SameSite=Lax, bodies must be JSON, and any
 * state-changing request that carries an Origin header must come from this host.
 */
function sameOriginWrites(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get('origin');
  if (origin) {
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = '';
    }
    const hosts = [req.get('host'), req.get('x-forwarded-host')].filter(Boolean);
    if (!hosts.includes(originHost)) throw forbidden('BAD_ORIGIN', 'Cross-site requests are not allowed.');
  }
  next();
}

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent) return;
  let status = 500;
  let code = 'INTERNAL';
  let message = 'Something went wrong on our side. Please try again.';
  let details: AppError['details'];
  if (err instanceof AppError) {
    ({ status, code, message, details } = err);
    if (err.headers) res.set(err.headers);
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'The request body is not valid JSON.';
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'The request body is too large.';
  } else if (err instanceof ConfigError) {
    // A missing setting (in practice: no database connected yet) is an outage,
    // not a crash, so say what is going on in words a visitor understands.
    status = 503;
    code = 'CONFIG_ERROR';
    message = "The live demo's database isn't connected right now, so the demo is paused. The full code is on GitHub.";
  } else if (/ServerSelectionError|MongoNetworkError/.test(err?.name ?? '')) {
    status = 503;
    code = 'DB_UNAVAILABLE';
    message = 'The database is unavailable right now. Please try again in a moment.';
  } else if (err?.name === 'CastError') {
    status = 404;
    code = 'NOT_FOUND';
    message = 'Not found.';
  } else if (err?.name === 'ValidationError') {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Some fields need attention.';
  }
  if (status >= 500) console.error('[api]', err);
  res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });
};

export function createApp(options: AppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', options.trustProxy ?? Boolean(process.env.VERCEL));

  const api = Router();
  api.use(
    helmet({
      contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    }),
  );
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  api.use(express.json({ limit: '32kb' }));
  api.use(cookieParser());
  api.use(sameOriginWrites);
  api.use(async (_req, _res, next) => {
    await connectDb();
    next();
  });

  api.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  api.use('/auth', authRouter);
  api.use('/demo', demoRouter);
  api.use('/business', businessRouter);
  api.use('/services', servicesRouter);
  api.use('/staff', staffRouter);
  api.use('/bookings', bookingsRouter);
  api.use('/dashboard', dashboardRouter);
  api.use('/public', publicRouter);
  api.use('/manage', manageRouter);
  api.use((req) => {
    throw notFound('NOT_FOUND', `No API route for ${req.method} ${req.path}.`);
  });
  api.use(errorHandler);

  app.use('/api', api);
  return app;
}
