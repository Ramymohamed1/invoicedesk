import type { Request, Response } from 'express';
import { signToken } from '../../lib/jwt';
import { currentUser, setAuthCookie } from '../../middleware/auth';
import * as User from '../../models/user.model';
import type { LoginInput, RegisterInput } from '../../validation/auth.schema';

export async function register(req: Request, res: Response): Promise<void> {
  const user = await User.register(req.body as RegisterInput);
  const token = signToken(user.id, user.tokenVersion);
  setAuthCookie(res, token);
  res.status(201).json({ data: { user: User.toAuthUser(user), token } });
}

export async function login(req: Request, res: Response): Promise<void> {
  const user = await User.authenticate(req.body as LoginInput);
  const token = signToken(user.id, user.tokenVersion);
  setAuthCookie(res, token);
  res.json({ data: { user: User.toAuthUser(user), token } });
}

export function me(req: Request, res: Response): void {
  res.json({ data: { user: currentUser(req) } });
}
