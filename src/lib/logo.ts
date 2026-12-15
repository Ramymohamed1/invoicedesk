/**
 * Logo uploads.
 *
 * The browser reads the file and posts it as a data URL in a hidden form field,
 * which keeps the upload a plain form post: no multipart parser, no new
 * dependency, and the same origin check every other form already goes through.
 *
 * Only PNG, JPEG and WebP are accepted. SVG is deliberately left out: an SVG
 * served from our own origin can run script, and this image is shown to every
 * visitor of a public invoice page.
 */

export const LOGO_MAX_BYTES = 300 * 1024;

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

export interface ParsedLogo {
  /** Base64 payload without the data URL prefix. */
  data: string;
  mimeType: string;
}

export type LogoParseResult = { ok: true; logo: ParsedLogo } | { ok: false; error: string };

export function parseLogoDataUrl(value: string): LogoParseResult {
  const match = DATA_URL.exec(value.trim());
  if (!match) {
    return { ok: false, error: 'Upload a PNG, JPEG or WebP image.' };
  }

  const mimeType = match[1]!;
  const data = match[2]!;
  if (!ALLOWED_TYPES.has(mimeType)) {
    return { ok: false, error: 'Upload a PNG, JPEG or WebP image.' };
  }

  const bytes = Math.floor((data.length * 3) / 4);
  if (bytes > LOGO_MAX_BYTES) {
    return { ok: false, error: `Keep the logo under ${Math.round(LOGO_MAX_BYTES / 1024)} KB.` };
  }
  if (bytes < 64) {
    return { ok: false, error: 'That file looks empty. Try another image.' };
  }

  return { ok: true, logo: { data, mimeType } };
}

/** The bytes to draw or serve, decoded from the stored base64. */
export function logoBytes(data: string): Buffer {
  return Buffer.from(data, 'base64');
}
