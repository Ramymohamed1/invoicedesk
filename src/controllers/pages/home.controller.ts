import type { Request, Response } from 'express';

export function start(req: Request, res: Response): void {
  res.redirect(req.user ? '/dashboard' : '/login');
}
