import type { z } from 'zod';
import { badRequest, notFound } from './errors.js';
import { objectIdSchema } from '../../shared/schemas.js';

/** Parse untrusted input with a Zod schema; failures become a 400 with per-field details. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw badRequest(
      'VALIDATION_ERROR',
      'Some fields need attention.',
      result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }
  return result.data;
}

/** Route ids that are not valid ObjectIds can never match a record, so they are a 404. */
export function parseId(value: unknown, what = 'Record'): string {
  const result = objectIdSchema.safeParse(value);
  if (!result.success) throw notFound('NOT_FOUND', `${what} not found.`);
  return result.data;
}
