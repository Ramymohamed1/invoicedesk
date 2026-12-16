import type { Request, Response } from 'express';
import { createGuestTenant } from '../../lib/demo-workspace';
import { signToken } from '../../lib/jwt';
import { setAuthCookie } from '../../middleware/auth';
import { errorPage } from '../../views/pages/error';
import { safeNext, text } from './page-helpers';

/**
 * The landing page.
 *
 * In demo mode a visitor who has no session is given a workspace immediately:
 * the rows are created, the session cookie is set and the browser lands on the
 * dashboard with sample invoices already in it. Outside demo mode this is the
 * usual "go to the dashboard or to the sign-in form".
 */
export async function start(req: Request, res: Response): Promise<void> {
  if (req.user) {
    res.redirect('/dashboard');
    return;
  }

  if (!req.app.locals.demoMode) {
    res.redirect('/login');
    return;
  }

  try {
    const guest = await createGuestTenant();
    setAuthCookie(res, signToken(guest.id, guest.tokenVersion));
    res.redirect(safeNext(text(req.query.next)));
  } catch (error) {
    // A database hiccup should read as "try again", not as a stack trace.
    console.error('Could not create a demo workspace', error);
    res.status(503).send(
      errorPage({
        status: 503,
        title: 'The demo is not available',
        message: 'A new demo workspace could not be created just now. Reload the page in a moment.',
      }),
    );
  }
}
