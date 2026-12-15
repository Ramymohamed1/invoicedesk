import type { Request, Response } from 'express';
import { currentUser } from '../../middleware/auth';
import * as Dashboard from '../../models/dashboard.model';
import * as Invoice from '../../models/invoice.model';
import { dashboardPage } from '../../views/pages/dashboard';
import { queryInt } from '../../lib/request';
import { flash, parseStatus, text } from './page-helpers';

export async function show(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const status = parseStatus(req.query.status);
  const q = text(req.query.q).trim();
  const page = queryInt(req.query.page, 1, 1, 100_000);

  const invoices = await Invoice.list(user.id, { status, q, page, pageSize: 8 });
  const summary = await Dashboard.summary(user.id);
  const messages = flash(req);

  res.send(
    dashboardPage({
      user,
      summary,
      page: invoices,
      filters: { status, q },
      notice: messages.notice,
      error: messages.error,
    }),
  );
}
