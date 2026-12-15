import type { Request } from 'express';
import { env } from '../config/env';

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

/**
 * Absolute base URL for links we show the user.
 *
 * APP_URL is the configured public address and wins whenever it is set, so a
 * forged Host header cannot put an attacker's domain into the invoice link we
 * hand to the owner. Only when it is unset (local development) do we fall back
 * to the request host, and then only if it is a plain host[:port] with no
 * credentials or path.
 */
export function baseUrl(req: Request): string {
  const configured = env.APP_URL?.trim();
  if (configured) return stripTrailingSlash(configured);

  const host = req.get('host') ?? '';
  if (/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(host)) {
    return `${req.protocol}://${host}`;
  }

  return 'http://localhost';
}

export function publicInvoiceUrl(req: Request, publicId: string): string {
  return `${baseUrl(req)}/i/${publicId}`;
}
