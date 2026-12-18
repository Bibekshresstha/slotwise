// Local development API on :3103. Without MONGODB_URI it runs an in-memory replica set and seeds it.
import { createApp } from './app.js';
import { connectDb } from './db.js';
import { ensureSharedDemo } from './services/demo.js';

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('server/dev.ts is for development only. Use `npm start` after `npm run build`.');
  }
  let stop: (() => Promise<unknown>) | undefined;
  if (!process.env.MONGODB_URI) {
    const { MongoMemoryReplSet } = await import('mongodb-memory-server-core');
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    process.env.MONGODB_URI = replSet.getUri('slotwise');
    stop = () => replSet.stop();
    console.log('[dev] MONGODB_URI is not set: using an in-memory MongoDB replica set (data resets on restart).');
  }
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void (stop?.() ?? Promise.resolve()).finally(() => process.exit(0));
    });
  }
  await connectDb();
  await ensureSharedDemo({ force: true });
  const port = Number(process.env.PORT ?? 3103);
  createApp().listen(port, () => console.log(`[dev] API ready on http://localhost:${port} (shared demo: /b/juniper-demo)`));
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
