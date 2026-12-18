// Playwright web server: the production build (dist/ + dist-server/) with NODE_ENV=production,
// backed by a throwaway in-memory replica set instead of Atlas.
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';

const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
process.env.MONGODB_URI = replSet.getUri('slotwise-e2e');
process.env.NODE_ENV = 'production';
process.env.JWT_SECRET ??= 'e2e-only-secret-0123456789abcdefghijklmnopqrstuvwxyz';
process.env.PORT ??= '3103';

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void replSet.stop().finally(() => process.exit(0));
  });
}

const entry = new URL('../dist-server/start.js', import.meta.url).href;
await import(entry);
