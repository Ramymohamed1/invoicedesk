import jwt from 'jsonwebtoken';
import { env } from '../config/env';

const ISSUER = 'invoicedesk';
const ALGORITHM = 'HS256' as const;

export interface TokenClaims {
  userId: string;
  tokenVersion: number;
}

/**
 * The token carries the account's token version. Signing out bumps that version,
 * so every token minted before the sign out stops verifying immediately instead
 * of staying usable until it expires.
 */
export function signToken(userId: string, tokenVersion: number): string {
  return jwt.sign({ ver: tokenVersion }, env.JWT_SECRET, {
    algorithm: ALGORITHM,
    subject: userId,
    issuer: ISSUER,
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

/** Returns the claims encoded in the token, or null when the token is invalid or expired. */
export function verifyToken(token: string): TokenClaims | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: [ALGORITHM],
      issuer: ISSUER,
    });
    if (typeof decoded === 'string' || !decoded.sub) return null;

    const version = (decoded as { ver?: unknown }).ver;
    return { userId: decoded.sub, tokenVersion: typeof version === 'number' ? version : 0 };
  } catch {
    return null;
  }
}
