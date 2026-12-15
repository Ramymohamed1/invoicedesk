import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { unprocessable } from '../lib/http';

export interface FieldError {
  field: string;
  message: string;
}

/** Parses req.body with a Zod schema and replaces it with the typed result. */
export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const errors: FieldError[] = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || '_',
        message: issue.message,
      }));
      next(unprocessable('Validation failed', errors));
      return;
    }
    req.body = result.data;
    next();
  };
}

/** Turns a ZodError into the { field, message } list the API returns. */
export function toFieldErrors(error: { issues: { path: PropertyKey[]; message: string }[] }): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || '_',
    message: issue.message,
  }));
}
