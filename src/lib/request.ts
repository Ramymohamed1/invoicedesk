/** Reads a single query string parameter, trimmed, or undefined when it is missing. */
export function queryText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

/** Express types route params as string or string[]; our routes only use single values. */
export function pathParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

/**
 * Reads an integer query parameter and clamps it. Anything that is not a finite
 * number (empty, "abc", "1e999", NaN) falls back instead of reaching Prisma,
 * where a NaN or Infinity would blow up the query.
 */
export function queryInt(value: unknown, fallback: number, min: number, max: number): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = typeof raw === 'string' ? Number(raw) : typeof raw === 'number' ? raw : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}
