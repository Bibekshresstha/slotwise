// Production-like local server: the built frontend (dist/) plus the same Express API on one origin.
// On Vercel the CDN serves dist/ and api/index.ts serves /api; this mirrors that layout locally.
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { createApp } from './app.js';
import { connectDb } from './db.js';
import { getConfig, requireMongoUri } from './lib/config.js';
import { ensureSharedDemo } from './services/demo.js';

async function main() {
  getConfig(); // throws if JWT_SECRET is missing in production
  requireMongoUri(); // fail loudly instead of silently using a throwaway database
  await connectDb();
  await ensureSharedDemo();

  const dist = path.resolve(process.cwd(), 'dist');
  const app = createApp();
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          objectSrc: ["'none'"],
        },
      },
      hsts: false,
    }),
  );
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(dist, { index: false }));
  app.get('/{*splat}', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(dist, 'index.html'));
  });

  const port = Number(process.env.PORT ?? 3103);
  app.listen(port, () => console.log(`[start] Slotwise on http://localhost:${port}`));
}

main().catch((err: unknown) => {
  console.error('[start] failed to start:', err instanceof Error ? err.message : err);
  process.exit(1);
});
