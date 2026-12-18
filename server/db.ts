import mongoose from 'mongoose';
import { requireMongoUri } from './lib/config.js';
import { allModels } from './models/index.js';

/**
 * Serverless-friendly connection: one cached promise per runtime instance, so warm
 * invocations reuse the pool and concurrent cold requests share a single connect().
 */
interface DbCache {
  promise?: Promise<typeof mongoose>;
}

const globalCache = globalThis as typeof globalThis & { __slotwiseDb?: DbCache };
const cache: DbCache = (globalCache.__slotwiseDb ??= {});

mongoose.set('strictQuery', true);

export async function connectDb(uri?: string): Promise<typeof mongoose> {
  if (!cache.promise) {
    const target = uri ?? requireMongoUri();
    cache.promise = mongoose
      .connect(target, { serverSelectionTimeoutMS: 8_000, maxPoolSize: 10 })
      .then(async (m) => {
        // Unique and TTL indexes are part of the correctness story, so wait for them.
        await Promise.all(allModels.map((model) => model.init()));
        return m;
      })
      .catch((err: unknown) => {
        cache.promise = undefined;
        throw err;
      });
  }
  return cache.promise;
}

export async function disconnectDb(): Promise<void> {
  cache.promise = undefined;
  await mongoose.disconnect();
}
