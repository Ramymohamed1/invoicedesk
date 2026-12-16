import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { env } from '../config/env';
import { verifyToken } from '../lib/jwt';
import { prisma } from '../models/prisma';
import { unauthorized } from '../lib/http';
import { authUserSelect, type AuthUser } from '../models/user.model';

export const AUTH_COOKIE = 'id_token';
export const AUTH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function readToken(req: Request): string | null {
  const header = req.get('authorization');
  if (header && header.startsWith('Bearer ')) return header.slice(7).trim();
  const cookies = req.cookies as Record<string, string> | undefined;
  return cookies?.[AUTH_COOKIE] ?? null;
}

/** Attaches req.user when a valid, still-revocable token comes in on the cookie or the header. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const token = readToken(req);
  if (!token) return next();

  const claims = verifyToken(token);
  if (!claims) return next();

  const user = await prisma.user.findUnique({
    where: { id: claims.userId },
    select: { ...authUserSelect, tokenVersion: true },
  });

  // A token minted before the last sign out carries an older version and is ignored.
  if (user && user.tokenVersion === claims.tokenVersion) {
    const { tokenVersion: _ignored, ...safe } = user;
    req.user = safe;
  }

  next();
};

export const requireApiAuth: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  next();
};

export const requirePageAuth: RequestHandler = (req, res, next) => {
  if (!req.user) {
    const next_ = encodeURIComponent(req.originalUrl);
    // In demo mode a visitor without a session is handed a workspace of their
    // own instead of a sign-in form.
    res.redirect(req.app.locals.demoMode ? `/?next=${next_}` : `/login?next=${next_}`);
    return;
  }
  next();
};

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    maxAge: AUTH_COOKIE_MAX_AGE_MS,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE, { path: '/' });
}

export type AuthedRequest = Request & { user: AuthUser; };

export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}

export type PageHandler = (req: Request, res: Response, next: NextFunction) => unknown;
