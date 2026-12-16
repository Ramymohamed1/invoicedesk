import type { Request, Response } from 'express';
import { isGuestEmail } from '../../lib/demo';
import { resetTenant } from '../../lib/demo-workspace';
import { currentUser } from '../../middleware/auth';
import { redirectWith } from './page-helpers';

/**
 * Puts the visitor's own workspace back to the sample data. The userId comes
 * from their session, so this can only ever rebuild the rows they own.
 */
export async function reset(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);

  if (!isGuestEmail(user.email)) {
    redirectWith(res, '/dashboard', { error: 'Only a demo workspace can be reset.' });
    return;
  }

  await resetTenant(user.id);
  redirectWith(res, '/dashboard', { notice: 'Your demo data is back: three clients and three invoices.' });
}
