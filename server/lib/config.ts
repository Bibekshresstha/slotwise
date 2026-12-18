export class ConfigError extends Error {
  override name = 'ConfigError';
}

export interface Config {
  isProduction: boolean;
  isTest: boolean;
  mongoUri: string | undefined;
  jwtSecret: Uint8Array;
  bcryptRounds: number;
}

const DEV_SECRET = 'slotwise-development-only-secret-do-not-use-in-production';

/** Read configuration lazily so serverless cold starts and tests see the current env. */
export function getConfig(): Config {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';
  const secret = process.env.JWT_SECRET ?? (isProduction ? '' : DEV_SECRET);
  if (isProduction && secret.length < 32) {
    throw new ConfigError('JWT_SECRET must be set to at least 32 characters in production.');
  }
  const rounds = Number(process.env.BCRYPT_ROUNDS ?? 12);
  return {
    isProduction,
    isTest: nodeEnv === 'test',
    mongoUri: process.env.MONGODB_URI || undefined,
    jwtSecret: new TextEncoder().encode(secret),
    bcryptRounds: Number.isInteger(rounds) && rounds >= 4 && rounds <= 15 ? rounds : 12,
  };
}

export function requireMongoUri(): string {
  const uri = getConfig().mongoUri;
  if (!uri) {
    throw new ConfigError(
      'MONGODB_URI is not set. Production needs a MongoDB connection string; locally, run `npm run dev` to use an in-memory database.',
    );
  }
  return uri;
}
