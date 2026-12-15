import type { Request, Response } from 'express';
import { currentUser } from '../../middleware/auth';
import * as Dashboard from '../../models/dashboard.model';
import * as Invoice from '../../models/invoice.model';

export async function summary(req: Request, res: Response): Promise<void> {
  const userId = currentUser(req).id;
  await Invoice.refreshOverdue(userId);
  res.json({ data: await Dashboard.summary(userId) });
}
