import type { ApiErrorDetail } from '../../shared/types.js';

/** An error that maps directly to `{ error: { code, message, details? } }` with a status code. */
export class AppError extends Error {
  override name = 'AppError';
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: ApiErrorDetail[],
    public readonly headers?: Record<string, string>,
  ) {
    super(message);
  }
}

export const badRequest = (code: string, message: string, details?: ApiErrorDetail[]) =>
  new AppError(400, code, message, details);
export const unauthorized = (code = 'UNAUTHENTICATED', message = 'Log in to continue.') =>
  new AppError(401, code, message);
export const forbidden = (code = 'FORBIDDEN', message = 'You do not have access to this.') =>
  new AppError(403, code, message);
export const notFound = (code = 'NOT_FOUND', message = 'Not found.') => new AppError(404, code, message);
export const conflict = (code: string, message: string) => new AppError(409, code, message);
export const tooManyRequests = (retryAfterSeconds: number, message = 'Too many attempts. Try again later.') =>
  new AppError(429, 'RATE_LIMITED', message, undefined, { 'Retry-After': String(Math.max(1, retryAfterSeconds)) });

export function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: number; writeErrors?: { code?: number; err?: { code?: number } }[]; cause?: unknown };
  if (e.code === 11000) return true;
  if (Array.isArray(e.writeErrors) && e.writeErrors.some((w) => w.code === 11000 || w.err?.code === 11000)) return true;
  return e.cause ? isDuplicateKeyError(e.cause) : false;
}
