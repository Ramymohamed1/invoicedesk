import type { Request, Response } from 'express';
import { HttpError } from '../../lib/http';
import { signToken } from '../../lib/jwt';
import { toFieldErrors } from '../../middleware/validate';
import { clearAuthCookie, setAuthCookie } from '../../middleware/auth';
import * as User from '../../models/user.model';
import { loginSchema, registerSchema } from '../../validation/auth.schema';
import { loginPage, registerPage } from '../../views/pages/auth';
import { redirectWith, safeNext, text } from './page-helpers';

/** A demo has no accounts: the landing page hands out a workspace instead. */
function isDemo(req: Request): boolean {
  return req.app.locals.demoMode === true;
}

export function showLogin(req: Request, res: Response): void {
  if (req.user) {
    res.redirect('/dashboard');
    return;
  }
  if (isDemo(req)) {
    res.redirect('/');
    return;
  }
  res.send(loginPage({ next: text(req.query.next) }));
}

export async function login(req: Request, res: Response): Promise<void> {
  if (isDemo(req)) {
    res.redirect('/');
    return;
  }

  const email = text(req.body.email);
  const next = safeNext(text(req.body.next));
  const parsed = loginSchema.safeParse({ email, password: text(req.body.password) });

  if (!parsed.success) {
    res.status(422).send(loginPage({ error: 'Enter your email and password.', email, next }));
    return;
  }

  try {
    const user = await User.authenticate(parsed.data);
    setAuthCookie(res, signToken(user.id, user.tokenVersion));
    res.redirect(next);
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) {
      res.status(401).send(loginPage({ error: error.message, email, next }));
      return;
    }
    throw error;
  }
}

export function showRegister(req: Request, res: Response): void {
  if (req.user) {
    res.redirect('/dashboard');
    return;
  }
  if (isDemo(req)) {
    res.redirect('/');
    return;
  }
  res.send(registerPage({}));
}

export async function register(req: Request, res: Response): Promise<void> {
  if (isDemo(req)) {
    res.redirect('/');
    return;
  }

  const parsed = registerSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(422).send(
      registerPage({
        errors: toFieldErrors(parsed.error),
        values: {
          businessName: text(req.body.businessName),
          email: text(req.body.email),
          currency: text(req.body.currency) || 'USD',
        },
      }),
    );
    return;
  }

  try {
    const user = await User.register(parsed.data);
    setAuthCookie(res, signToken(user.id, 0));
    redirectWith(res, '/dashboard', { notice: `Welcome, ${user.businessName}. Create your first invoice below.` });
  } catch (error) {
    if (error instanceof HttpError && error.status === 409) {
      res.status(409).send(
        registerPage({
          error: error.message,
          values: { businessName: text(req.body.businessName), email: text(req.body.email) },
        }),
      );
      return;
    }
    throw error;
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  // Bumping the token version is what actually ends the session; clearing the
  // cookie alone would leave a copied token usable until it expired.
  if (req.user) await User.revokeSessions(req.user.id);
  clearAuthCookie(res);
  redirectWith(res, '/login', { notice: 'You are signed out.' });
}
