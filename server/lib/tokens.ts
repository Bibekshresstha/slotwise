import { createHash, randomBytes } from 'node:crypto';

/** Manage links carry a random token; only its SHA-256 hash is stored. */
export function createManageToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function randomId(bytes = 4): string {
  return randomBytes(bytes).toString('hex');
}
